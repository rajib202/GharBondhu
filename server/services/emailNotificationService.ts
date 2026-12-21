import nodemailer from 'nodemailer';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import type {
  AdminEmailNotificationSettings,
  EmailNotificationEventKey,
  EmailNotificationEventsConfig,
  EmailNotificationLogRecord,
  SafeUser,
  UserNotificationPreferenceRecord,
} from '../../src/shared/types.ts';
import { HAS_SMTP_ENV, SMTP_ENV } from '../config.ts';
import { demoStore, mysqlStore } from '../db/index.ts';
import { AppError } from '../utils/errors.ts';
import { decryptSecretValue, encryptSecretValue } from './smsOtpService.ts';
import { dispatchMarketplacePushNotifications } from './pushNotificationService.ts';

const DEFAULT_EVENTS: EmailNotificationEventsConfig = {
  new_booking: true,
  booking_confirmed_assigned: true,
  customer_cancelled: true,
  provider_unable_cancelled: true,
  provider_registered: true,
  refund_dispute_opened: true,
  payout_requested: true,
  payment_submitted: true,
};

interface InternalEmailSettings {
  smtpEnabled: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassPlain: string;
  smtpPassEnc: string | null;
  fromEmail: string;
  fromName: string;
  events: EmailNotificationEventsConfig;
  updatedAt: string;
}

const memEmailState = {
  settings: {
    smtpEnabled: HAS_SMTP_ENV,
    smtpHost: SMTP_ENV.host,
    smtpPort: SMTP_ENV.port,
    smtpSecure: SMTP_ENV.secure,
    smtpUser: SMTP_ENV.user,
    smtpPassPlain: SMTP_ENV.pass,
    smtpPassEnc: null as string | null,
    fromEmail: SMTP_ENV.from,
    fromName: 'GharBondhu Notifications',
    events: { ...DEFAULT_EVENTS },
    updatedAt: new Date().toISOString(),
  } as InternalEmailSettings,
  userPrefs: new Map<number, UserNotificationPreferenceRecord>(),
  logs: [] as EmailNotificationLogRecord[],
  dedupKeys: new Set<string>(),
  nextLogId: 1,
};

export type EmailSendOverride = (msg: {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}) => Promise<void>;

let testSendOverride: EmailSendOverride | null = null;
export function __setEmailTestTransport(fn: EmailSendOverride | null) {
  testSendOverride = fn;
}

function isTableMissing(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === 'ER_NO_SUCH_TABLE' || code === '42S02';
}

function maskSecret(val: string): string {
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 4) return '••••';
  return `••••••••${trimmed.slice(-4)}`;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseEventsJson(raw: unknown): EmailNotificationEventsConfig {
  if (!raw) return { ...DEFAULT_EVENTS };
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : (raw as Record<string, unknown>);
    return {
      new_booking: obj.new_booking !== false,
      booking_confirmed_assigned: obj.booking_confirmed_assigned !== false,
      customer_cancelled: obj.customer_cancelled !== false,
      provider_unable_cancelled: obj.provider_unable_cancelled !== false,
      provider_registered: obj.provider_registered !== false,
      refund_dispute_opened: obj.refund_dispute_opened !== false,
      payout_requested: obj.payout_requested !== false,
      payment_submitted: obj.payment_submitted !== false,
    };
  } catch {
    return { ...DEFAULT_EVENTS };
  }
}

async function loadInternalSettings(): Promise<InternalEmailSettings> {
  if (!mysqlStore) {
    return { ...memEmailState.settings, events: { ...memEmailState.settings.events } };
  }
  try {
    const [rows] = await mysqlStore.getPool().query<RowDataPacket[]>(
      'SELECT * FROM email_notification_settings WHERE id = 1 LIMIT 1'
    );
    if (!rows.length) {
      return {
        smtpEnabled: HAS_SMTP_ENV,
        smtpHost: SMTP_ENV.host,
        smtpPort: SMTP_ENV.port,
        smtpSecure: SMTP_ENV.secure,
        smtpUser: SMTP_ENV.user,
        smtpPassPlain: SMTP_ENV.pass,
        smtpPassEnc: null,
        fromEmail: SMTP_ENV.from,
        fromName: 'GharBondhu Notifications',
        events: { ...DEFAULT_EVENTS },
        updatedAt: new Date().toISOString(),
      };
    }
    const r = rows[0];
    const encPass = r.smtp_pass_enc ? String(r.smtp_pass_enc) : null;
    const decPass = encPass ? decryptSecretValue(encPass) : '';
    return {
      smtpEnabled: Boolean(Number(r.smtp_enabled)),
      smtpHost: String(r.smtp_host || SMTP_ENV.host || ''),
      smtpPort: Number(r.smtp_port || SMTP_ENV.port || 587),
      smtpSecure: Boolean(Number(r.smtp_secure ?? SMTP_ENV.secure)),
      smtpUser: String(r.smtp_user || SMTP_ENV.user || ''),
      smtpPassPlain: decPass || SMTP_ENV.pass || '',
      smtpPassEnc: encPass,
      fromEmail: String(r.from_email || SMTP_ENV.from || r.smtp_user || ''),
      fromName: String(r.from_name || 'GharBondhu Notifications'),
      events: parseEventsJson(r.events_json),
      updatedAt: r.updated_at ? new Date(r.updated_at as string).toISOString() : new Date().toISOString(),
    };
  } catch (err) {
    if (isTableMissing(err)) {
      return { ...memEmailState.settings, events: { ...memEmailState.settings.events } };
    }
    throw err;
  }
}

function toPublicSettings(internal: InternalEmailSettings): AdminEmailNotificationSettings {
  return {
    smtpEnabled: internal.smtpEnabled,
    smtpHost: internal.smtpHost,
    smtpPort: internal.smtpPort,
    smtpSecure: internal.smtpSecure,
    smtpUser: internal.smtpUser,
    smtpHasPassword: Boolean(internal.smtpPassPlain),
    smtpPasswordMasked: maskSecret(internal.smtpPassPlain),
    smtpEnvConfigured: HAS_SMTP_ENV,
    fromEmail: internal.fromEmail,
    fromName: internal.fromName,
    events: { ...internal.events },
    updatedAt: internal.updatedAt,
  };
}

export async function getAdminEmailSettings(actor: SafeUser): Promise<AdminEmailNotificationSettings> {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Only Super Admin can view SMTP email configuration.');
  }
  const internal = await loadInternalSettings();
  return toPublicSettings(internal);
}

const updateEmailSettingsSchema = z.object({
  smtpEnabled: z.boolean().optional(),
  smtpHost: z.string().trim().max(180).optional(),
  smtpPort: z.coerce.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().trim().max(180).optional(),
  smtpPass: z.string().max(240).optional(),
  clearSmtpPass: z.boolean().optional(),
  fromEmail: z.string().trim().max(180).optional(),
  fromName: z.string().trim().max(140).optional(),
  events: z
    .object({
      new_booking: z.boolean().optional(),
      booking_confirmed_assigned: z.boolean().optional(),
      customer_cancelled: z.boolean().optional(),
      provider_unable_cancelled: z.boolean().optional(),
      provider_registered: z.boolean().optional(),
      refund_dispute_opened: z.boolean().optional(),
      payout_requested: z.boolean().optional(),
      payment_submitted: z.boolean().optional(),
    })
    .optional(),
});

export async function updateAdminEmailSettings(
  actor: SafeUser,
  body: unknown
): Promise<AdminEmailNotificationSettings> {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Only Super Admin can update SMTP email settings.');
  }
  const parsed = updateEmailSettingsSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || 'Invalid SMTP email configuration.');
  }
  const current = await loadInternalSettings();
  const data = parsed.data;
  const nextEvents: EmailNotificationEventsConfig = {
    ...current.events,
    ...(data.events || {}),
  };

  let nextPassPlain = current.smtpPassPlain;
  let nextPassEnc = current.smtpPassEnc;
  if (data.clearSmtpPass) {
    nextPassPlain = '';
    nextPassEnc = null;
  } else if (typeof data.smtpPass === 'string' && data.smtpPass.trim().length > 0) {
    nextPassPlain = data.smtpPass.trim();
    nextPassEnc = encryptSecretValue(nextPassPlain);
  }

  const next: InternalEmailSettings = {
    smtpEnabled: data.smtpEnabled ?? current.smtpEnabled,
    smtpHost: data.smtpHost !== undefined ? data.smtpHost : current.smtpHost,
    smtpPort: data.smtpPort ?? current.smtpPort,
    smtpSecure: data.smtpSecure ?? current.smtpSecure,
    smtpUser: data.smtpUser !== undefined ? data.smtpUser : current.smtpUser,
    smtpPassPlain: nextPassPlain,
    smtpPassEnc: nextPassEnc,
    fromEmail: data.fromEmail !== undefined ? data.fromEmail : current.fromEmail,
    fromName: data.fromName !== undefined && data.fromName ? data.fromName : current.fromName,
    events: nextEvents,
    updatedAt: new Date().toISOString(),
  };

  if (next.smtpEnabled && (!next.smtpHost || !next.fromEmail)) {
    throw new AppError(400, 'SMTP host and From email are required before enabling outgoing emails.');
  }

  if (!mysqlStore) {
    memEmailState.settings = next;
    return toPublicSettings(next);
  }

  await mysqlStore.getPool().query(
    `INSERT INTO email_notification_settings
       (id, smtp_enabled, smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass_enc, from_email, from_name, events_json, updated_by)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       smtp_enabled = VALUES(smtp_enabled),
       smtp_host = VALUES(smtp_host),
       smtp_port = VALUES(smtp_port),
       smtp_secure = VALUES(smtp_secure),
       smtp_user = VALUES(smtp_user),
       smtp_pass_enc = VALUES(smtp_pass_enc),
       from_email = VALUES(from_email),
       from_name = VALUES(from_name),
       events_json = VALUES(events_json),
       updated_by = VALUES(updated_by)`,
    [
      next.smtpEnabled ? 1 : 0,
      next.smtpHost,
      next.smtpPort,
      next.smtpSecure ? 1 : 0,
      next.smtpUser,
      next.smtpPassEnc,
      next.fromEmail,
      next.fromName,
      JSON.stringify(next.events),
      actor.id,
    ]
  );

  return getAdminEmailSettings(actor);
}

export async function getUserNotificationPreferences(user: SafeUser): Promise<UserNotificationPreferenceRecord> {
  if (!mysqlStore) {
    return (
      memEmailState.userPrefs.get(user.id) || {
        userId: user.id,
        emailEnabled: true,
        inAppEnabled: true,
      }
    );
  }
  try {
    const [rows] = await mysqlStore.getPool().query<RowDataPacket[]>(
      'SELECT * FROM user_notification_preferences WHERE user_id = ? LIMIT 1',
      [user.id]
    );
    if (!rows.length) {
      return { userId: user.id, emailEnabled: true, inAppEnabled: true };
    }
    return {
      userId: user.id,
      emailEnabled: Boolean(Number(rows[0].email_enabled)),
      inAppEnabled: Boolean(Number(rows[0].in_app_enabled)),
      updatedAt: rows[0].updated_at ? new Date(rows[0].updated_at as string).toISOString() : undefined,
    };
  } catch (err) {
    if (isTableMissing(err)) {
      return { userId: user.id, emailEnabled: true, inAppEnabled: true };
    }
    throw err;
  }
}

export async function updateUserNotificationPreferences(
  user: SafeUser,
  input: { emailEnabled?: boolean; inAppEnabled?: boolean }
): Promise<UserNotificationPreferenceRecord> {
  const cur = await getUserNotificationPreferences(user);
  const next: UserNotificationPreferenceRecord = {
    userId: user.id,
    emailEnabled: input.emailEnabled ?? cur.emailEnabled,
    inAppEnabled: input.inAppEnabled ?? cur.inAppEnabled,
    updatedAt: new Date().toISOString(),
  };
  if (!mysqlStore) {
    memEmailState.userPrefs.set(user.id, next);
    return next;
  }
  try {
    await mysqlStore.getPool().query(
      `INSERT INTO user_notification_preferences (user_id, email_enabled, in_app_enabled)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE
         email_enabled = VALUES(email_enabled),
         in_app_enabled = VALUES(in_app_enabled)`,
      [user.id, next.emailEnabled ? 1 : 0, next.inAppEnabled ? 1 : 0]
    );
  } catch (err) {
    if (!isTableMissing(err)) throw err;
  }
  return next;
}

async function isEmailOptedIn(userId: number | null | undefined): Promise<boolean> {
  if (!userId) return true;
  if (!mysqlStore) {
    const p = memEmailState.userPrefs.get(userId);
    return p ? p.emailEnabled : true;
  }
  try {
    const [rows] = await mysqlStore.getPool().query<RowDataPacket[]>(
      'SELECT email_enabled FROM user_notification_preferences WHERE user_id = ? LIMIT 1',
      [userId]
    );
    if (!rows.length) return true;
    return Boolean(Number(rows[0].email_enabled));
  } catch {
    return true;
  }
}

async function deliverViaTransport(
  settings: InternalEmailSettings,
  msg: { to: string; subject: string; text: string; html: string }
): Promise<void> {
  const from = settings.fromName
    ? `"${settings.fromName.replace(/"/g, '')}" <${settings.fromEmail || settings.smtpUser}>`
    : settings.fromEmail || settings.smtpUser;

  if (testSendOverride) {
    await testSendOverride({ from, ...msg });
    return;
  }

  const transporter = nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpSecure,
    auth: settings.smtpUser
      ? {
          user: settings.smtpUser,
          pass: settings.smtpPassPlain,
        }
      : undefined,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
  });

  await transporter.sendMail({
    from,
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
  });
}

function renderEmailHtml(subject: string, greeting: string, bodyLines: string[], ctaLabel?: string): string {
  const bodyHtml = bodyLines
    .map((line) => `<p style="margin:0 0 10px;color:#334155;font-size:14px;line-height:1.55;">${escapeHtml(line)}</p>`)
    .join('');
  const footer = ctaLabel
    ? `<p style="margin:18px 0 0;padding:12px 16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;color:#0F2342;font-size:13px;font-weight:600;">${escapeHtml(ctaLabel)}</p>`
    : '';
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#F4F6F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
      <div style="background:#0F2342;padding:18px 24px;color:#FFFFFF;">
        <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#FDBA74;font-weight:700;">GharBondhu Marketplace</div>
        <h1 style="margin:6px 0 0;font-size:18px;font-weight:700;color:#FFFFFF;">${escapeHtml(subject)}</h1>
      </div>
      <div style="padding:22px 24px;">
        <p style="margin:0 0 12px;color:#0F172A;font-size:14px;font-weight:600;">${escapeHtml(greeting)}</p>
        ${bodyHtml}
        ${footer}
      </div>
      <div style="padding:14px 24px;border-top:1px solid #E2E8F0;background:#F8FAFC;color:#64748B;font-size:12px;">
        Automated operational notice from GharBondhu. You can manage alert preferences from your portal account.
      </div>
    </div>
  </body>
</html>`;
}

async function recordEmailLog(entry: {
  dedupKey: string | null;
  recipientUserId: number | null;
  recipientEmail: string;
  recipientRole: string | null;
  cityId: number | null;
  eventType: string;
  subject: string;
  bodyPreview: string;
  status: EmailNotificationLogRecord['status'];
  attemptCount: number;
  lastError: string | null;
  sentAt: string | null;
}): Promise<number | null> {
  if (!mysqlStore) {
    if (entry.dedupKey && memEmailState.dedupKeys.has(entry.dedupKey)) {
      return null;
    }
    if (entry.dedupKey) memEmailState.dedupKeys.add(entry.dedupKey);
    const id = memEmailState.nextLogId++;
    memEmailState.logs.unshift({
      id,
      dedupKey: entry.dedupKey,
      recipientUserId: entry.recipientUserId,
      recipientEmail: entry.recipientEmail,
      recipientRole: entry.recipientRole,
      cityId: entry.cityId,
      eventType: entry.eventType,
      subject: entry.subject.slice(0, 240),
      bodyPreview: entry.bodyPreview.slice(0, 360),
      status: entry.status,
      attemptCount: entry.attemptCount,
      lastError: entry.lastError,
      createdAt: new Date().toISOString(),
      sentAt: entry.sentAt,
    });
    if (memEmailState.logs.length > 500) memEmailState.logs.length = 500;
    return id;
  }

  try {
    const [res] = await mysqlStore.getPool().query<ResultSetHeader>(
      `INSERT INTO email_notification_logs
         (dedup_key, recipient_user_id, recipient_email, recipient_role, city_id, event_type, subject, body_preview, status, attempt_count, last_error, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.dedupKey,
        entry.recipientUserId,
        entry.recipientEmail.slice(0, 180),
        entry.recipientRole,
        entry.cityId,
        entry.eventType.slice(0, 64),
        entry.subject.slice(0, 240),
        entry.bodyPreview.slice(0, 360),
        entry.status,
        entry.attemptCount,
        entry.lastError ? entry.lastError.slice(0, 360) : null,
        entry.sentAt ? new Date(entry.sentAt) : null,
      ]
    );
    return res.insertId;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ER_DUP_ENTRY') return null; // Already logged / deduplicated
    if (isTableMissing(err)) return null;
    console.error('[EmailLog] Write error:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function updateEmailLogStatus(
  logId: number | null,
  status: EmailNotificationLogRecord['status'],
  attemptCount: number,
  lastError: string | null,
  sentAt: string | null
) {
  if (!logId) return;
  if (!mysqlStore) {
    const row = memEmailState.logs.find((l) => l.id === logId);
    if (row) {
      row.status = status;
      row.attemptCount = attemptCount;
      row.lastError = lastError;
      row.sentAt = sentAt;
    }
    return;
  }
  try {
    await mysqlStore.getPool().query(
      `UPDATE email_notification_logs
       SET status = ?, attempt_count = ?, last_error = ?, sent_at = ?
       WHERE id = ?`,
      [status, attemptCount, lastError ? lastError.slice(0, 360) : null, sentAt ? new Date(sentAt) : null, logId]
    );
  } catch {
    // Non-fatal
  }
}

export async function getEmailNotificationLogs(actor: SafeUser, limit = 100): Promise<EmailNotificationLogRecord[]> {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Only Super Admin can inspect platform email delivery logs.');
  }
  const safeLimit = Math.max(1, Math.min(250, Math.round(limit)));
  if (!mysqlStore) {
    return memEmailState.logs.slice(0, safeLimit);
  }
  try {
    const [rows] = await mysqlStore.getPool().query<RowDataPacket[]>(
      'SELECT * FROM email_notification_logs ORDER BY created_at DESC LIMIT ?',
      [safeLimit]
    );
    return rows.map((r) => ({
      id: Number(r.id),
      dedupKey: r.dedup_key ? String(r.dedup_key) : null,
      recipientUserId: r.recipient_user_id ? Number(r.recipient_user_id) : null,
      recipientEmail: String(r.recipient_email),
      recipientRole: r.recipient_role ? String(r.recipient_role) : null,
      cityId: r.city_id ? Number(r.city_id) : null,
      eventType: String(r.event_type),
      subject: String(r.subject),
      bodyPreview: String(r.body_preview || ''),
      status: r.status as EmailNotificationLogRecord['status'],
      attemptCount: Number(r.attempt_count || 0),
      lastError: r.last_error ? String(r.last_error) : null,
      createdAt: new Date(r.created_at as string).toISOString(),
      sentAt: r.sent_at ? new Date(r.sent_at as string).toISOString() : null,
    }));
  } catch (err) {
    if (isTableMissing(err)) return [];
    throw err;
  }
}

/**
 * Resolves Super Admins (platform-wide) + City Admins strictly scoped to `cityId`.
 * Never leaks notifications across unrelated cities!
 */
export async function resolveAdminEmailRecipients(cityId?: number | null): Promise<
  Array<{ userId: number; email: string; fullName: string; role: 'admin' | 'city_admin'; cityId: number | null }>
> {
  const results: Array<{
    userId: number;
    email: string;
    fullName: string;
    role: 'admin' | 'city_admin';
    cityId: number | null;
  }> = [];

  if (!mysqlStore) {
    for (const u of demoStore.users) {
      if (!u.isActive || !u.email || !u.email.includes('@')) continue;
      if (u.role === 'admin') {
        results.push({ userId: u.id, email: u.email, fullName: u.fullName, role: 'admin', cityId: null });
      } else if (
        u.role === 'city_admin' &&
        cityId !== null &&
        cityId !== undefined &&
        u.cityAdminProfile?.cityId === cityId
      ) {
        results.push({
          userId: u.id,
          email: u.email,
          fullName: u.fullName,
          role: 'city_admin',
          cityId: u.cityAdminProfile.cityId,
        });
      }
    }
    return results;
  }

  const [superRows] = await mysqlStore.getPool().query<RowDataPacket[]>(
    "SELECT id, full_name, email FROM users WHERE role = 'admin' AND is_active = 1 AND email LIKE '%@%'"
  );
  for (const r of superRows) {
    results.push({
      userId: Number(r.id),
      email: String(r.email),
      fullName: String(r.full_name),
      role: 'admin',
      cityId: null,
    });
  }

  if (cityId !== null && cityId !== undefined) {
    const [cityRows] = await mysqlStore.getPool().query<RowDataPacket[]>(
      `SELECT u.id, u.full_name, u.email, ca.city_id
       FROM users u
       INNER JOIN city_admins ca ON ca.user_id = u.id
       WHERE u.role = 'city_admin' AND u.is_active = 1 AND ca.is_active = 1 AND ca.city_id = ? AND u.email LIKE '%@%'`,
      [cityId]
    );
    for (const r of cityRows) {
      results.push({
        userId: Number(r.id),
        email: String(r.email),
        fullName: String(r.full_name),
        role: 'city_admin',
        cityId: Number(r.city_id),
      });
    }
  }
  return results;
}

async function resolveUserEmailRecipient(userId: number): Promise<{
  userId: number;
  email: string;
  fullName: string;
  role: string;
} | null> {
  if (!mysqlStore) {
    const u = demoStore.users.find((x) => x.id === userId && x.isActive);
    if (!u || !u.email || !u.email.includes('@')) return null;
    return { userId: u.id, email: u.email, fullName: u.fullName, role: u.role };
  }
  const [rows] = await mysqlStore.getPool().query<RowDataPacket[]>(
    "SELECT id, full_name, email, role FROM users WHERE id = ? AND is_active = 1 AND email LIKE '%@%' LIMIT 1",
    [userId]
  );
  if (!rows.length) return null;
  return {
    userId: Number(rows[0].id),
    email: String(rows[0].email),
    fullName: String(rows[0].full_name),
    role: String(rows[0].role),
  };
}

async function enqueueSingleEmail(payload: {
  dedupKey: string | null;
  recipientUserId: number | null;
  recipientEmail: string;
  recipientRole: string | null;
  cityId: number | null;
  eventType: EmailNotificationEventKey | 'test';
  subject: string;
  greeting: string;
  lines: string[];
  ctaLabel?: string;
  bypassEventToggle?: boolean;
}): Promise<{ status: EmailNotificationLogRecord['status']; error?: string }> {
  const email = String(payload.recipientEmail || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return { status: 'skipped_unconfigured', error: 'Invalid recipient email' };
  }

  const settings = await loadInternalSettings();
  const preview = payload.lines.join(' ').slice(0, 340);

  if (!payload.bypassEventToggle) {
    if (payload.eventType !== 'test' && !settings.events[payload.eventType]) {
      await recordEmailLog({
        ...payload,
        recipientEmail: email,
        bodyPreview: preview,
        status: 'skipped_disabled',
        attemptCount: 0,
        lastError: `Event "${payload.eventType}" disabled in email notification settings.`,
        sentAt: null,
      });
      return { status: 'skipped_disabled' };
    }
    const optedIn = await isEmailOptedIn(payload.recipientUserId);
    if (!optedIn) {
      await recordEmailLog({
        ...payload,
        recipientEmail: email,
        bodyPreview: preview,
        status: 'skipped_disabled',
        attemptCount: 0,
        lastError: 'Recipient disabled email notifications in user preferences.',
        sentAt: null,
      });
      return { status: 'skipped_disabled' };
    }
  }

  if (!settings.smtpEnabled || !settings.smtpHost || !settings.fromEmail) {
    if (!testSendOverride) {
      await recordEmailLog({
        ...payload,
        recipientEmail: email,
        bodyPreview: preview,
        status: 'skipped_unconfigured',
        attemptCount: 0,
        lastError: 'SMTP delivery is disabled or not yet configured.',
        sentAt: null,
      });
      return { status: 'skipped_unconfigured' };
    }
  }

  const logId = await recordEmailLog({
    ...payload,
    recipientEmail: email,
    bodyPreview: preview,
    status: 'queued',
    attemptCount: 0,
    lastError: null,
    sentAt: null,
  });

  // Deduplicated already -> skip re-sending
  if (payload.dedupKey && logId === null) {
    return { status: 'sent' };
  }

  const html = renderEmailHtml(payload.subject, payload.greeting, payload.lines, payload.ctaLabel);
  const text = `${payload.greeting}\n\n${payload.lines.join('\n')}${payload.ctaLabel ? `\n\n${payload.ctaLabel}` : ''}`;

  let attempts = 0;
  let lastError: string | null = null;
  const maxAttempts = testSendOverride ? 1 : 3;

  while (attempts < maxAttempts) {
    attempts += 1;
    try {
      await deliverViaTransport(settings, {
        to: email,
        subject: payload.subject,
        text,
        html,
      });
      const sentAt = new Date().toISOString();
      await updateEmailLogStatus(logId, 'sent', attempts, null, sentAt);
      return { status: 'sent' };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempts < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempts * 350));
      }
    }
  }

  await updateEmailLogStatus(logId, 'failed', attempts, lastError, null);
  return { status: 'failed', error: lastError || 'SMTP send failed' };
}

export async function sendTestEmailNotification(
  actor: SafeUser,
  targetEmail?: string
): Promise<{ ok: boolean; status: EmailNotificationLogRecord['status']; targetEmail: string; message: string }> {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Only Super Admin can run an SMTP test email.');
  }
  const dest = (targetEmail || actor.email || '').trim();
  if (!dest || !dest.includes('@')) {
    throw new AppError(400, 'Provide a valid recipient email address for the SMTP test.');
  }
  const settings = await loadInternalSettings();
  if ((!settings.smtpHost || !settings.fromEmail) && !testSendOverride) {
    throw new AppError(400, 'Save your SMTP host and From email first before sending a test email.');
  }

  const result = await enqueueSingleEmail({
    dedupKey: null,
    recipientUserId: actor.id,
    recipientEmail: dest,
    recipientRole: actor.role,
    cityId: null,
    eventType: 'test',
    subject: 'GharBondhu SMTP Email Test Verification',
    greeting: `Hello ${actor.fullName},`,
    lines: [
      'This is a test verification email triggered from the GharBondhu Super Admin Notification Console.',
      `SMTP Host: ${settings.smtpHost || 'test-transport'}:${settings.smtpPort} (TLS/SSL: ${settings.smtpSecure ? 'Yes' : 'STARTTLS/Auto'})`,
    ],
    ctaLabel: 'Your transactional notification delivery pipeline is working cleanly.',
    bypassEventToggle: true,
  });

  if (result.status === 'failed') {
    throw new AppError(502, `SMTP test failed: ${result.error || 'Check credentials and port'}`);
  }

  return {
    ok: result.status === 'sent',
    status: result.status,
    targetEmail: dest,
    message:
      result.status === 'sent'
        ? `Test email delivered successfully to ${dest}.`
        : `Test email recorded as ${result.status}.`,
  };
}

export interface MarketplaceEmailEventInput {
  eventType: EmailNotificationEventKey;
  dedupSeed: string;
  cityId?: number | null;
  subject: string;
  lines: string[];
  ctaLabel?: string;
  includeAdmins?: boolean;
  directUserIds?: number[];
}

function defaultRouteForEvent(eventType: EmailNotificationEventKey): string {
  switch (eventType) {
    case 'new_booking':
    case 'booking_confirmed_assigned':
    case 'customer_cancelled':
    case 'provider_unable_cancelled':
      return '/customer/bookings';
    case 'refund_dispute_opened':
    case 'payment_submitted':
      return '/customer/invoices';
    case 'provider_registered':
    case 'payout_requested':
      return '/admin';
    default:
      return '/';
  }
}

/**
 * Triggers non-blocking email AND native push notifications routed strictly by role and city.
 */
export function dispatchMarketplaceEventEmails(input: MarketplaceEmailEventInput): void {
  setImmediate(() => {
    void dispatchMarketplaceEventEmailsNow(input).catch((err) => {
      console.error('[EmailDispatch] Background error:', err instanceof Error ? err.message : err);
    });
  });
  dispatchMarketplacePushNotifications({
    eventType: input.eventType,
    dedupSeed: input.dedupSeed,
    cityId: input.cityId ?? null,
    title: input.subject,
    body: input.lines[0] || input.ctaLabel || input.subject,
    route: defaultRouteForEvent(input.eventType),
    includeAdmins: input.includeAdmins,
    directUserIds: input.directUserIds,
  });
}

export async function dispatchMarketplaceEventEmailsNow(input: MarketplaceEmailEventInput): Promise<void> {
  const recipients = new Map<
    string,
    { userId: number | null; email: string; fullName: string; role: string; cityId: number | null }
  >();

  if (input.includeAdmins !== false) {
    const adminRecipients = await resolveAdminEmailRecipients(input.cityId ?? null);
    for (const adm of adminRecipients) {
      recipients.set(adm.email.toLowerCase(), adm);
    }
  }

  if (input.directUserIds?.length) {
    for (const uid of input.directUserIds) {
      const u = await resolveUserEmailRecipient(uid);
      if (u && !recipients.has(u.email.toLowerCase())) {
        recipients.set(u.email.toLowerCase(), {
          ...u,
          cityId: input.cityId ?? null,
        });
      }
    }
  }

  for (const r of recipients.values()) {
    await enqueueSingleEmail({
      dedupKey: `${input.eventType}:${input.dedupSeed}:${r.email.toLowerCase()}`,
      recipientUserId: r.userId,
      recipientEmail: r.email,
      recipientRole: r.role,
      cityId: input.cityId ?? r.cityId ?? null,
      eventType: input.eventType,
      subject: input.subject,
      greeting: `Hello ${r.fullName},`,
      lines: input.lines,
      ctaLabel: input.ctaLabel,
    });
  }
}
