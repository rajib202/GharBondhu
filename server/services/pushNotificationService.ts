import crypto from 'crypto';
import { getMessaging } from 'firebase-admin/messaging';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import type {
  PushDevicePlatform,
  PushDeviceRecord,
  PushNotificationEventKey,
  PushNotificationLogRecord,
  PushNotificationStatus,
  SafeUser,
} from '../../src/shared/types.ts';
import { HAS_FIREBASE_ADMIN_CERT } from '../config.ts';
import { demoStore, mysqlStore } from '../db/index.ts';
import { AppError } from '../utils/errors.ts';
import { getFirebaseAdminAppForMessaging } from './firebaseAdmin.ts';

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
  'UNREGISTERED',
]);

export interface PushSendRequest {
  token: string;
  platform: PushDevicePlatform;
  title: string;
  body: string;
  data: Record<string, string>;
}

export interface PushSendResponse {
  ok: boolean;
  messageId?: string;
  invalidToken?: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export type PushTransportOverride = (req: PushSendRequest) => Promise<PushSendResponse>;

interface MemDeviceRow {
  id: number;
  userId: number;
  platform: PushDevicePlatform;
  tokenHash: string;
  deviceToken: string;
  deviceLabel: string | null;
  appVersion: string | null;
  status: 'active' | 'inactive' | 'invalid';
  invalidReason: string | null;
  registeredAt: string;
  lastUsedAt: string;
  updatedAt: string;
}

const memPushState = {
  devices: [] as MemDeviceRow[],
  logs: [] as PushNotificationLogRecord[],
  dedupKeys: new Set<string>(),
  nextDeviceId: 1,
  nextLogId: 1,
};

let testPushTransport: PushTransportOverride | null = null;

/** Test hook to inject a deterministic FCM transport without live Firebase credentials. */
export function __setPushTestTransport(fn: PushTransportOverride | null) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Push test transport override is forbidden in production.');
  }
  testPushTransport = fn;
}

export function __resetPushStateForTests() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Push state reset is forbidden in production.');
  }
  memPushState.devices = [];
  memPushState.logs = [];
  memPushState.dedupKeys.clear();
  memPushState.nextDeviceId = 1;
  memPushState.nextLogId = 1;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function maskToken(token: string): string {
  const clean = token.trim();
  if (clean.length <= 12) return '••••••••';
  return `${clean.slice(0, 6)}••••••${clean.slice(-6)}`;
}

function isTableMissing(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === 'ER_NO_SUCH_TABLE' || code === '42S02';
}

function sanitizeRoute(rawRoute: string | undefined | null): string {
  const clean = String(rawRoute || '').trim();
  if (!clean || !clean.startsWith('/') || clean.startsWith('//')) return '/';
  return clean.slice(0, 180);
}

export const registerPushTokenSchema = z.object({
  token: z.string().trim().min(16, 'Invalid push device token.').max(512, 'Push device token is too long.'),
  platform: z.enum(['android', 'ios', 'web']),
  deviceLabel: z.string().trim().max(120).optional().nullable(),
  appVersion: z.string().trim().max(32).optional().nullable(),
});

export const removePushTokenSchema = z.object({
  token: z.string().trim().min(16, 'Invalid push device token.').max(512, 'Push device token is too long.'),
});

function toPublicDevice(row: {
  id: number;
  userId: number;
  platform: PushDevicePlatform;
  deviceToken: string;
  deviceLabel: string | null;
  appVersion: string | null;
  status: 'active' | 'inactive' | 'invalid';
  invalidReason: string | null;
  registeredAt: string;
  lastUsedAt: string;
}): PushDeviceRecord {
  return {
    id: row.id,
    userId: row.userId,
    platform: row.platform,
    tokenPreview: maskToken(row.deviceToken),
    deviceLabel: row.deviceLabel,
    appVersion: row.appVersion,
    status: row.status,
    invalidReason: row.invalidReason,
    registeredAt: row.registeredAt,
    lastUsedAt: row.lastUsedAt,
  };
}

/**
 * Registers or refreshes a native device token strictly for the authenticated session user.
 * Never accepts a client-supplied userId or role. Globally deduplicates tokens by SHA-256 hash.
 */
export async function registerPushDeviceToken(
  actor: SafeUser,
  rawInput: unknown
): Promise<PushDeviceRecord> {
  const parsed = registerPushTokenSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || 'Invalid device token registration request.');
  }

  const token = parsed.data.token;
  const tokenHash = hashToken(token);
  const platform = parsed.data.platform;
  const deviceLabel = parsed.data.deviceLabel ? parsed.data.deviceLabel.trim().slice(0, 120) : null;
  const appVersion = parsed.data.appVersion ? parsed.data.appVersion.trim().slice(0, 32) : null;
  const nowIso = new Date().toISOString();

  if (!mysqlStore) {
    const existing = memPushState.devices.find((d) => d.tokenHash === tokenHash);
    if (existing) {
      // Transfer token cleanly if another user logged into the same physical device
      existing.userId = actor.id;
      existing.platform = platform;
      existing.deviceToken = token;
      existing.deviceLabel = deviceLabel ?? existing.deviceLabel;
      existing.appVersion = appVersion ?? existing.appVersion;
      existing.status = 'active';
      existing.invalidReason = null;
      existing.lastUsedAt = nowIso;
      existing.updatedAt = nowIso;
      return toPublicDevice(existing);
    }

    const row: MemDeviceRow = {
      id: memPushState.nextDeviceId++,
      userId: actor.id,
      platform,
      tokenHash,
      deviceToken: token,
      deviceLabel,
      appVersion,
      status: 'active',
      invalidReason: null,
      registeredAt: nowIso,
      lastUsedAt: nowIso,
      updatedAt: nowIso,
    };
    memPushState.devices.unshift(row);
    return toPublicDevice(row);
  }

  const pool = mysqlStore.getPool();
  try {
    await pool.query(
      `INSERT INTO user_push_device_tokens
         (user_id, platform, token_hash, device_token, device_label, app_version, status, invalid_reason, registered_at, last_used_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', NULL, NOW(), NOW())
       ON DUPLICATE KEY UPDATE
         user_id = VALUES(user_id),
         platform = VALUES(platform),
         device_token = VALUES(device_token),
         device_label = COALESCE(VALUES(device_label), device_label),
         app_version = COALESCE(VALUES(app_version), app_version),
         status = 'active',
         invalid_reason = NULL,
         last_used_at = NOW()`,
      [actor.id, platform, tokenHash, token, deviceLabel, appVersion]
    );

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, user_id, platform, device_token, device_label, app_version, status, invalid_reason, registered_at, last_used_at
       FROM user_push_device_tokens
       WHERE token_hash = ? AND user_id = ?
       LIMIT 1`,
      [tokenHash, actor.id]
    );

    if (!rows.length) {
      throw new AppError(500, 'Unable to confirm push device registration.');
    }

    const r = rows[0];
    return toPublicDevice({
      id: Number(r.id),
      userId: Number(r.user_id),
      platform: r.platform as PushDevicePlatform,
      deviceToken: String(r.device_token),
      deviceLabel: r.device_label ? String(r.device_label) : null,
      appVersion: r.app_version ? String(r.app_version) : null,
      status: r.status as 'active' | 'inactive' | 'invalid',
      invalidReason: r.invalid_reason ? String(r.invalid_reason) : null,
      registeredAt: new Date(r.registered_at as string).toISOString(),
      lastUsedAt: new Date(r.last_used_at as string).toISOString(),
    });
  } catch (err) {
    if (isTableMissing(err)) {
      throw new AppError(
        503,
        'Push notification storage is not initialized yet. Apply database migration 019.',
        'PUSH_STORAGE_NOT_READY'
      );
    }
    throw err;
  }
}

/**
 * Deactivates a push token owned strictly by the authenticated user.
 */
export async function removePushDeviceToken(actor: SafeUser, rawInput: unknown): Promise<{ removed: boolean }> {
  const parsed = removePushTokenSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || 'Invalid device token.');
  }
  return deactivatePushTokenForUserId(actor.id, parsed.data.token);
}

/**
 * Safe logout helper: deactivates the token ONLY if it belongs to `userId`.
 * Never throws on missing tables or invalid tokens so logout always succeeds.
 */
export async function deactivatePushTokenForUserId(
  userId: number,
  rawToken: string | undefined | null
): Promise<{ removed: boolean }> {
  const token = String(rawToken || '').trim();
  if (!token || token.length < 16 || token.length > 512) {
    return { removed: false };
  }
  const tokenHash = hashToken(token);

  if (!mysqlStore) {
    const match = memPushState.devices.find((d) => d.tokenHash === tokenHash && d.userId === userId);
    if (!match) return { removed: false };
    match.status = 'inactive';
    match.invalidReason = 'user_logout';
    match.updatedAt = new Date().toISOString();
    return { removed: true };
  }

  try {
    const [res] = await mysqlStore.getPool().query<ResultSetHeader>(
      `UPDATE user_push_device_tokens
       SET status = 'inactive', invalid_reason = 'user_logout'
       WHERE token_hash = ? AND user_id = ?`,
      [tokenHash, userId]
    );
    return { removed: res.affectedRows > 0 };
  } catch (err) {
    if (isTableMissing(err)) return { removed: false };
    console.error('[PushTokens] Logout deactivation error:', err instanceof Error ? err.message : err);
    return { removed: false };
  }
}

export async function listUserPushDevices(actor: SafeUser): Promise<PushDeviceRecord[]> {
  if (!mysqlStore) {
    return memPushState.devices
      .filter((d) => d.userId === actor.id)
      .map((d) => toPublicDevice(d));
  }

  try {
    const [rows] = await mysqlStore.getPool().query<RowDataPacket[]>(
      `SELECT id, user_id, platform, device_token, device_label, app_version, status, invalid_reason, registered_at, last_used_at
       FROM user_push_device_tokens
       WHERE user_id = ?
       ORDER BY last_used_at DESC`,
      [actor.id]
    );
    return rows.map((r) =>
      toPublicDevice({
        id: Number(r.id),
        userId: Number(r.user_id),
        platform: r.platform as PushDevicePlatform,
        deviceToken: String(r.device_token),
        deviceLabel: r.device_label ? String(r.device_label) : null,
        appVersion: r.app_version ? String(r.app_version) : null,
        status: r.status as 'active' | 'inactive' | 'invalid',
        invalidReason: r.invalid_reason ? String(r.invalid_reason) : null,
        registeredAt: new Date(r.registered_at as string).toISOString(),
        lastUsedAt: new Date(r.last_used_at as string).toISOString(),
      })
    );
  } catch (err) {
    if (isTableMissing(err)) return [];
    throw err;
  }
}

export async function markPushTokenInvalid(deviceTokenId: number, reason: string): Promise<void> {
  const cleanReason = reason.slice(0, 160);
  if (!mysqlStore) {
    const d = memPushState.devices.find((x) => x.id === deviceTokenId);
    if (d) {
      d.status = 'invalid';
      d.invalidReason = cleanReason;
      d.updatedAt = new Date().toISOString();
    }
    return;
  }
  try {
    await mysqlStore.getPool().query(
      `UPDATE user_push_device_tokens
       SET status = 'invalid', invalid_reason = ?
       WHERE id = ?`,
      [cleanReason, deviceTokenId]
    );
  } catch {
    // Non-fatal cleanup
  }
}

async function touchPushTokenLastUsed(deviceTokenId: number): Promise<void> {
  if (!mysqlStore) {
    const d = memPushState.devices.find((x) => x.id === deviceTokenId);
    if (d) {
      d.lastUsedAt = new Date().toISOString();
      d.updatedAt = d.lastUsedAt;
    }
    return;
  }
  try {
    await mysqlStore.getPool().query(
      'UPDATE user_push_device_tokens SET last_used_at = NOW() WHERE id = ?',
      [deviceTokenId]
    );
  } catch {
    // Non-fatal
  }
}

async function isInAppOrPushEnabled(userId: number): Promise<boolean> {
  if (!mysqlStore) return true;
  try {
    const [rows] = await mysqlStore.getPool().query<RowDataPacket[]>(
      'SELECT in_app_enabled FROM user_notification_preferences WHERE user_id = ? LIMIT 1',
      [userId]
    );
    if (!rows.length) return true;
    return Boolean(Number(rows[0].in_app_enabled));
  } catch {
    return true;
  }
}

async function listActiveDevicesForUser(userId: number): Promise<
  Array<{ id: number; userId: number; platform: PushDevicePlatform; deviceToken: string }>
> {
  if (!mysqlStore) {
    return memPushState.devices
      .filter((d) => d.userId === userId && d.status === 'active')
      .map((d) => ({ id: d.id, userId: d.userId, platform: d.platform, deviceToken: d.deviceToken }));
  }
  try {
    const [rows] = await mysqlStore.getPool().query<RowDataPacket[]>(
      `SELECT id, user_id, platform, device_token
       FROM user_push_device_tokens
       WHERE user_id = ? AND status = 'active'`,
      [userId]
    );
    return rows.map((r) => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      platform: r.platform as PushDevicePlatform,
      deviceToken: String(r.device_token),
    }));
  } catch (err) {
    if (isTableMissing(err)) return [];
    throw err;
  }
}

/**
 * Resolves Super Admins (platform-wide) + City Admins strictly scoped to `cityId`.
 * Never leaks events across unrelated cities.
 */
export async function resolveAdminPushRecipients(
  cityId?: number | null
): Promise<Array<{ userId: number; role: 'admin' | 'city_admin'; cityId: number | null }>> {
  const results: Array<{ userId: number; role: 'admin' | 'city_admin'; cityId: number | null }> = [];

  if (!mysqlStore) {
    for (const u of demoStore.users) {
      if (!u.isActive) continue;
      if (u.role === 'admin') {
        results.push({ userId: u.id, role: 'admin', cityId: null });
      } else if (
        u.role === 'city_admin' &&
        cityId !== null &&
        cityId !== undefined &&
        u.cityAdminProfile?.cityId === cityId
      ) {
        results.push({ userId: u.id, role: 'city_admin', cityId: u.cityAdminProfile.cityId });
      }
    }
    return results;
  }

  const [superRows] = await mysqlStore.getPool().query<RowDataPacket[]>(
    "SELECT id FROM users WHERE role = 'admin' AND is_active = 1"
  );
  for (const r of superRows) {
    results.push({ userId: Number(r.id), role: 'admin', cityId: null });
  }

  if (cityId !== null && cityId !== undefined) {
    const [cityRows] = await mysqlStore.getPool().query<RowDataPacket[]>(
      `SELECT u.id, ca.city_id
       FROM users u
       INNER JOIN city_admins ca ON ca.user_id = u.id
       WHERE u.role = 'city_admin' AND u.is_active = 1 AND ca.is_active = 1 AND ca.city_id = ?`,
      [cityId]
    );
    for (const r of cityRows) {
      results.push({ userId: Number(r.id), role: 'city_admin', cityId: Number(r.city_id) });
    }
  }
  return results;
}

async function resolveUserRoleForPush(userId: number): Promise<{ userId: number; role: string } | null> {
  if (!mysqlStore) {
    const u = demoStore.users.find((x) => x.id === userId && x.isActive);
    return u ? { userId: u.id, role: u.role } : null;
  }
  const [rows] = await mysqlStore.getPool().query<RowDataPacket[]>(
    'SELECT id, role FROM users WHERE id = ? AND is_active = 1 LIMIT 1',
    [userId]
  );
  if (!rows.length) return null;
  return { userId: Number(rows[0].id), role: String(rows[0].role) };
}

async function recordPushLog(entry: {
  dedupKey: string | null;
  recipientUserId: number | null;
  recipientRole: string | null;
  cityId: number | null;
  deviceTokenId: number | null;
  platform: string | null;
  eventType: string;
  title: string;
  body: string;
  route: string | null;
  providerMessageId: string | null;
  status: PushNotificationLogRecord['status'];
  lastError: string | null;
  sentAt: string | null;
}): Promise<number | null> {
  if (!mysqlStore) {
    if (entry.dedupKey && memPushState.dedupKeys.has(entry.dedupKey)) {
      return null;
    }
    if (entry.dedupKey) memPushState.dedupKeys.add(entry.dedupKey);
    const id = memPushState.nextLogId++;
    memPushState.logs.unshift({
      id,
      dedupKey: entry.dedupKey,
      recipientUserId: entry.recipientUserId,
      recipientRole: entry.recipientRole,
      cityId: entry.cityId,
      deviceTokenId: entry.deviceTokenId,
      platform: entry.platform,
      eventType: entry.eventType,
      title: entry.title.slice(0, 160),
      body: entry.body.slice(0, 400),
      route: entry.route,
      providerMessageId: entry.providerMessageId,
      status: entry.status,
      lastError: entry.lastError,
      createdAt: new Date().toISOString(),
      sentAt: entry.sentAt,
    });
    if (memPushState.logs.length > 500) memPushState.logs.length = 500;
    return id;
  }

  try {
    const [res] = await mysqlStore.getPool().query<ResultSetHeader>(
      `INSERT INTO push_notification_logs
         (dedup_key, recipient_user_id, recipient_role, city_id, device_token_id, platform, event_type, title, body, route, provider_message_id, status, last_error, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.dedupKey,
        entry.recipientUserId,
        entry.recipientRole,
        entry.cityId,
        entry.deviceTokenId,
        entry.platform,
        entry.eventType.slice(0, 64),
        entry.title.slice(0, 160),
        entry.body.slice(0, 400),
        entry.route ? entry.route.slice(0, 200) : null,
        entry.providerMessageId ? entry.providerMessageId.slice(0, 180) : null,
        entry.status,
        entry.lastError ? entry.lastError.slice(0, 320) : null,
        entry.sentAt ? new Date(entry.sentAt) : null,
      ]
    );
    return res.insertId;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ER_DUP_ENTRY') return null;
    if (isTableMissing(err)) return null;
    console.error('[PushLog] Write error:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function updatePushLogStatus(
  logId: number | null,
  status: PushNotificationLogRecord['status'],
  providerMessageId: string | null,
  lastError: string | null,
  sentAt: string | null
): Promise<void> {
  if (!logId) return;
  if (!mysqlStore) {
    const row = memPushState.logs.find((l) => l.id === logId);
    if (row) {
      row.status = status;
      row.providerMessageId = providerMessageId;
      row.lastError = lastError;
      row.sentAt = sentAt;
    }
    return;
  }
  try {
    await mysqlStore.getPool().query(
      `UPDATE push_notification_logs
       SET status = ?, provider_message_id = ?, last_error = ?, sent_at = ?
       WHERE id = ?`,
      [
        status,
        providerMessageId ? providerMessageId.slice(0, 180) : null,
        lastError ? lastError.slice(0, 320) : null,
        sentAt ? new Date(sentAt) : null,
        logId,
      ]
    );
  } catch {
    // Non-fatal
  }
}

async function sendViaFcmOrTest(req: PushSendRequest): Promise<PushSendResponse> {
  if (testPushTransport) {
    return testPushTransport(req);
  }

  const app = getFirebaseAdminAppForMessaging();
  if (!app) {
    return {
      ok: false,
      errorCode: 'FCM_NOT_CONFIGURED',
      errorMessage: 'Firebase Admin service account credentials are not configured on this server.',
    };
  }

  try {
    const messaging = getMessaging(app);
    const messageId = await messaging.send({
      token: req.token,
      notification: {
        title: req.title,
        body: req.body,
      },
      data: req.data,
      android: {
        priority: 'high',
        notification: {
          channelId: 'gharbondhu_alerts',
          color: '#0F2342',
          sound: 'default',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            badge: 1,
          },
        },
      },
    });
    return { ok: true, messageId };
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
    const msg = err instanceof Error ? err.message : String(err);
    const invalidToken = INVALID_TOKEN_CODES.has(code);
    return {
      ok: false,
      invalidToken,
      errorCode: code || 'FCM_SEND_ERROR',
      errorMessage: msg.slice(0, 300),
    };
  }
}

export interface MarketplacePushEventInput {
  eventType: PushNotificationEventKey;
  dedupSeed: string;
  cityId?: number | null;
  title: string;
  body: string;
  route?: string;
  data?: Record<string, string>;
  includeAdmins?: boolean;
  directUserIds?: number[];
}

/**
 * Fires non-blocking role- and city-scoped push notifications.
 * Never throws or disrupts booking/payment/cancellation transactions.
 */
export function dispatchMarketplacePushNotifications(input: MarketplacePushEventInput): void {
  setImmediate(() => {
    void dispatchMarketplacePushNotificationsNow(input).catch((err) => {
      console.error('[PushDispatch] Background error:', err instanceof Error ? err.message : err);
    });
  });
}

export async function dispatchMarketplacePushNotificationsNow(
  input: MarketplacePushEventInput
): Promise<{
  sent: number;
  failed: number;
  invalidTokensDeactivated: number;
  skippedUnconfigured: number;
  skippedNoDevice: number;
  skippedDuplicate: number;
}> {
  const stats = {
    sent: 0,
    failed: 0,
    invalidTokensDeactivated: 0,
    skippedUnconfigured: 0,
    skippedNoDevice: 0,
    skippedDuplicate: 0,
  };

  const recipients = new Map<number, { userId: number; role: string; cityId: number | null }>();

  if (input.includeAdmins !== false) {
    const admins = await resolveAdminPushRecipients(input.cityId ?? null);
    for (const adm of admins) {
      recipients.set(adm.userId, adm);
    }
  }

  if (input.directUserIds?.length) {
    for (const uid of input.directUserIds) {
      if (!uid || recipients.has(uid)) continue;
      const u = await resolveUserRoleForPush(uid);
      if (u) {
        recipients.set(u.userId, { ...u, cityId: input.cityId ?? null });
      }
    }
  }

  const safeRoute = sanitizeRoute(input.route);
  const fcmReady = Boolean(testPushTransport || HAS_FIREBASE_ADMIN_CERT);

  for (const recipient of recipients.values()) {
    const optedIn = await isInAppOrPushEnabled(recipient.userId);
    if (!optedIn) {
      await recordPushLog({
        dedupKey: `${input.eventType}:${input.dedupSeed}:u${recipient.userId}:optout`,
        recipientUserId: recipient.userId,
        recipientRole: recipient.role,
        cityId: input.cityId ?? recipient.cityId ?? null,
        deviceTokenId: null,
        platform: null,
        eventType: input.eventType,
        title: input.title,
        body: input.body,
        route: safeRoute,
        providerMessageId: null,
        status: 'skipped_disabled',
        lastError: 'Recipient disabled app notifications.',
        sentAt: null,
      });
      continue;
    }

    const devices = await listActiveDevicesForUser(recipient.userId);
    if (!devices.length) {
      stats.skippedNoDevice += 1;
      continue;
    }

    for (const device of devices) {
      const dedupKey = `${input.eventType}:${input.dedupSeed}:u${recipient.userId}:d${device.id}`;

      if (!fcmReady) {
        const logId = await recordPushLog({
          dedupKey,
          recipientUserId: recipient.userId,
          recipientRole: recipient.role,
          cityId: input.cityId ?? recipient.cityId ?? null,
          deviceTokenId: device.id,
          platform: device.platform,
          eventType: input.eventType,
          title: input.title,
          body: input.body,
          route: safeRoute,
          providerMessageId: null,
          status: 'skipped_unconfigured',
          lastError: 'Firebase Admin service account credentials are not configured.',
          sentAt: null,
        });
        if (logId === null) stats.skippedDuplicate += 1;
        else stats.skippedUnconfigured += 1;
        continue;
      }

      const logId = await recordPushLog({
        dedupKey,
        recipientUserId: recipient.userId,
        recipientRole: recipient.role,
        cityId: input.cityId ?? recipient.cityId ?? null,
        deviceTokenId: device.id,
        platform: device.platform,
        eventType: input.eventType,
        title: input.title,
        body: input.body,
        route: safeRoute,
        providerMessageId: null,
        status: 'queued',
        lastError: null,
        sentAt: null,
      });

      if (logId === null) {
        stats.skippedDuplicate += 1;
        continue;
      }

      const dataPayload: Record<string, string> = {
        eventType: input.eventType,
        route: safeRoute,
        ...(input.data || {}),
      };

      const resp = await sendViaFcmOrTest({
        token: device.deviceToken,
        platform: device.platform,
        title: input.title,
        body: input.body,
        data: dataPayload,
      });

      if (resp.ok) {
        stats.sent += 1;
        await touchPushTokenLastUsed(device.id);
        await updatePushLogStatus(logId, 'sent', resp.messageId || null, null, new Date().toISOString());
      } else if (resp.invalidToken) {
        stats.invalidTokensDeactivated += 1;
        await markPushTokenInvalid(device.id, resp.errorCode || 'invalid_token');
        await updatePushLogStatus(
          logId,
          'invalid_token',
          null,
          resp.errorMessage || resp.errorCode || 'Device token invalid or unregistered',
          null
        );
      } else {
        stats.failed += 1;
        await updatePushLogStatus(
          logId,
          'failed',
          null,
          resp.errorMessage || resp.errorCode || 'Push send failed',
          null
        );
      }
    }
  }

  return stats;
}

export async function getPushNotificationStatus(actor: SafeUser): Promise<PushNotificationStatus> {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Only Super Admin can inspect push delivery status.');
  }
  if (!mysqlStore) {
    return {
      fcmConfigured: HAS_FIREBASE_ADMIN_CERT,
      activeDevices: memPushState.devices.filter((d) => d.status === 'active').length,
      androidActiveDevices: memPushState.devices.filter((d) => d.status === 'active' && d.platform === 'android').length,
      iosActiveDevices: memPushState.devices.filter((d) => d.status === 'active' && d.platform === 'ios').length,
      invalidDevices: memPushState.devices.filter((d) => d.status === 'invalid').length,
    };
  }
  try {
    const [rows] = await mysqlStore.getPool().query<RowDataPacket[]>(
      `SELECT platform, status, COUNT(*) AS cnt
       FROM user_push_device_tokens
       GROUP BY platform, status`
    );
    let activeDevices = 0;
    let androidActiveDevices = 0;
    let iosActiveDevices = 0;
    let invalidDevices = 0;
    for (const r of rows) {
      const cnt = Number(r.cnt || 0);
      if (r.status === 'active') {
        activeDevices += cnt;
        if (r.platform === 'android') androidActiveDevices += cnt;
        if (r.platform === 'ios') iosActiveDevices += cnt;
      } else if (r.status === 'invalid') {
        invalidDevices += cnt;
      }
    }
    return {
      fcmConfigured: HAS_FIREBASE_ADMIN_CERT,
      activeDevices,
      androidActiveDevices,
      iosActiveDevices,
      invalidDevices,
    };
  } catch (err) {
    if (isTableMissing(err)) {
      return {
        fcmConfigured: HAS_FIREBASE_ADMIN_CERT,
        activeDevices: 0,
        androidActiveDevices: 0,
        iosActiveDevices: 0,
        invalidDevices: 0,
      };
    }
    throw err;
  }
}

export async function getPushNotificationLogs(
  actor: SafeUser,
  limit = 100
): Promise<PushNotificationLogRecord[]> {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Only Super Admin can inspect push delivery logs.');
  }
  const safeLimit = Math.max(1, Math.min(250, Math.round(limit)));
  if (!mysqlStore) {
    return memPushState.logs.slice(0, safeLimit);
  }
  try {
    const [rows] = await mysqlStore.getPool().query<RowDataPacket[]>(
      'SELECT * FROM push_notification_logs ORDER BY created_at DESC LIMIT ?',
      [safeLimit]
    );
    return rows.map((r) => ({
      id: Number(r.id),
      dedupKey: r.dedup_key ? String(r.dedup_key) : null,
      recipientUserId: r.recipient_user_id ? Number(r.recipient_user_id) : null,
      recipientRole: r.recipient_role ? String(r.recipient_role) : null,
      cityId: r.city_id ? Number(r.city_id) : null,
      deviceTokenId: r.device_token_id ? Number(r.device_token_id) : null,
      platform: r.platform ? String(r.platform) : null,
      eventType: String(r.event_type),
      title: String(r.title),
      body: String(r.body || ''),
      route: r.route ? String(r.route) : null,
      providerMessageId: r.provider_message_id ? String(r.provider_message_id) : null,
      status: r.status as PushNotificationLogRecord['status'],
      lastError: r.last_error ? String(r.last_error) : null,
      createdAt: new Date(r.created_at as string).toISOString(),
      sentAt: r.sent_at ? new Date(r.sent_at as string).toISOString() : null,
    }));
  } catch (err) {
    if (isTableMissing(err)) return [];
    throw err;
  }
}
