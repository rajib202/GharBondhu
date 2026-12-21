import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import cookieParser from 'cookie-parser';
import express from 'express';
import { demoStore, initDatabase } from '../server/db/index.ts';
import { SESSION_COOKIE_NAME } from '../server/config.ts';
import { attachSession } from '../server/middleware/auth.ts';
import apiRoutes from '../server/routes/api.ts';
import authRoutes from '../server/routes/auth.ts';
import {
  __resetPushStateForTests,
  __setPushTestTransport,
  dispatchMarketplacePushNotificationsNow,
} from '../server/services/pushNotificationService.ts';

function makeServer() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(attachSession);
  app.use('/api/auth', authRoutes);
  app.use('/api', apiRoutes);
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function reqJson(
  baseUrl: string,
  path: string,
  opts: { method?: string; sid?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = { 'X-Requested-With': 'GharBondhu' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.sid) headers.Cookie = `${SESSION_COOKIE_NAME}=${opts.sid}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

async function run() {
  await initDatabase();
  __resetPushStateForTests();

  const city1 = demoStore.cities[0];
  const city2 = demoStore.cities.find((c) => c.id !== city1.id);
  assert.ok(city1 && city2, 'Need at least 2 seeded cities for city-scope push test');

  const superAdmin =
    demoStore.users.find((u) => u.role === 'admin') ||
    (await demoStore.createAdmin('V5 Super Admin', 'v5-admin@local.invalid', '9000011100', 'V5Admin@2026'));

  const city1Admin = await demoStore.createCityAdmin(superAdmin, {
    fullName: 'V5 City1 Admin',
    email: 'v5-city1@example.com',
    phone: '9864055001',
    password: 'Password@123',
    cityId: city1.id,
    permissions: {
      canApproveProviders: true,
      canManagePricing: true,
      canManageComplaints: true,
    },
  });
  const city2Admin = await demoStore.createCityAdmin(superAdmin, {
    fullName: 'V5 City2 Admin',
    email: 'v5-city2@example.com',
    phone: '9864055002',
    password: 'Password@123',
    cityId: city2.id,
    permissions: {
      canApproveProviders: true,
      canManagePricing: true,
      canManageComplaints: true,
    },
  });
  const customer = await demoStore.registerCustomer({
    fullName: 'V5 Customer',
    email: 'v5-cust@example.com',
    phone: '9864055003',
    password: 'Password@123',
    city: city1.name,
  });

  const ttlMs = 24 * 60 * 60 * 1000;
  const sidSuper = await demoStore.createSession(superAdmin.id, ttlMs);
  const sidCity1 = await demoStore.createSession(city1Admin.userId, ttlMs);
  const sidCity2 = await demoStore.createSession(city2Admin.userId, ttlMs);
  const sidCust = await demoStore.createSession(customer.id, ttlMs);

  const sentPushes: Array<{ token: string; platform: string; title: string; route: string }> = [];
  const invalidToken = 'fcm-android-invalid-token-000000000001';
  __setPushTestTransport(async (req) => {
    if (req.token === invalidToken) {
      return {
        ok: false,
        invalidToken: true,
        errorCode: 'messaging/registration-token-not-registered',
        errorMessage: 'Token unregistered',
      };
    }
    sentPushes.push({
      token: req.token,
      platform: req.platform,
      title: req.title,
      route: req.data.route || '/',
    });
    return { ok: true, messageId: `msg-${sentPushes.length}` };
  });

  const { server, baseUrl } = await makeServer();
  try {
    // 1. Unauthenticated device registration must return 401
    const unauth = await reqJson(baseUrl, '/api/notifications/devices', {
      method: 'POST',
      body: { token: 'fcm-unauth-token-1234567890', platform: 'android' },
    });
    assert.equal(unauth.status, 401);

    // 2. Spoofed userId/role in body is ignored; owner strictly derives from session
    const regAndroid = await reqJson(baseUrl, '/api/notifications/devices', {
      method: 'POST',
      sid: sidCust,
      body: {
        userId: superAdmin.id, // spoof attempt
        role: 'admin', // spoof attempt
        token: 'fcm-cust-android-token-0000000001',
        platform: 'android',
        deviceLabel: 'Pixel 8',
        appVersion: '1.0.0',
      },
    });
    assert.equal(regAndroid.status, 201);
    const devAndroid = regAndroid.json.device as { userId: number; tokenPreview: string; status: string };
    assert.equal(devAndroid.userId, customer.id, 'Token must bind strictly to session user');
    assert.equal(devAndroid.status, 'active');
    assert.ok(!devAndroid.tokenPreview.includes('0000000001') || devAndroid.tokenPreview.includes('•••'), 'Token must be masked');

    // 3. Multiple devices per user + duplicate token upsert
    const regIos = await reqJson(baseUrl, '/api/notifications/devices', {
      method: 'POST',
      sid: sidCust,
      body: { token: 'apns-cust-ios-token-000000000002', platform: 'ios', deviceLabel: 'iPhone 15' },
    });
    assert.equal(regIos.status, 201);

    // Duplicate registration of same token must NOT create a third row
    const regDup = await reqJson(baseUrl, '/api/notifications/devices', {
      method: 'POST',
      sid: sidCust,
      body: { token: 'fcm-cust-android-token-0000000001', platform: 'android' },
    });
    assert.equal(regDup.status, 201);
    const custDevices = await reqJson(baseUrl, '/api/notifications/devices', { sid: sidCust });
    assert.equal((custDevices.json.devices as unknown[]).length, 2, 'Duplicate token must deduplicate');

    // 4. Cross-user token removal must be blocked (removed: false)
    const crossRemove = await reqJson(baseUrl, '/api/notifications/devices', {
      method: 'DELETE',
      sid: sidCity1,
      body: { token: 'fcm-cust-android-token-0000000001' },
    });
    assert.equal(crossRemove.status, 200);
    assert.equal(crossRemove.json.removed, false);

    // Register devices for Super Admin, City 1 Admin, City 2 Admin, and an invalid token
    await reqJson(baseUrl, '/api/notifications/devices', {
      method: 'POST',
      sid: sidSuper,
      body: { token: 'fcm-super-admin-token-0000000003', platform: 'android' },
    });
    await reqJson(baseUrl, '/api/notifications/devices', {
      method: 'POST',
      sid: sidCity1,
      body: { token: 'fcm-city1-admin-token-0000000004', platform: 'android' },
    });
    await reqJson(baseUrl, '/api/notifications/devices', {
      method: 'POST',
      sid: sidCity2,
      body: { token: 'fcm-city2-admin-token-0000000005', platform: 'android' },
    });
    await reqJson(baseUrl, '/api/notifications/devices', {
      method: 'POST',
      sid: sidCust,
      body: { token: invalidToken, platform: 'android' },
    });

    // 5. Role & city-scoped dispatch + invalid token auto-deactivation + dedup
    sentPushes.length = 0;
    const stats1 = await dispatchMarketplacePushNotificationsNow({
      eventType: 'new_booking',
      dedupSeed: 'v5-bk-101',
      cityId: city1.id,
      title: 'New Booking GB-101',
      body: 'Booking created in City 1',
      route: '/customer/bookings',
      directUserIds: [customer.id],
    });
    // Expected: customer (2 valid + 1 invalid), superAdmin (1), city1Admin (1) => 4 sent, 1 invalid; city2Admin MUST NOT receive!
    assert.equal(stats1.sent, 4, `Expected 4 sent pushes, got ${JSON.stringify(stats1)}`);
    assert.equal(stats1.invalidTokensDeactivated, 1);
    assert.ok(
      !sentPushes.some((p) => p.token === 'fcm-city2-admin-token-0000000005'),
      'City 2 Admin must NEVER receive City 1 push notifications'
    );
    assert.ok(sentPushes.some((p) => p.token === 'fcm-city1-admin-token-0000000004'));
    assert.ok(sentPushes.some((p) => p.token === 'fcm-super-admin-token-0000000003'));

    // Repeat same event -> ZERO duplicates sent
    sentPushes.length = 0;
    const stats2 = await dispatchMarketplacePushNotificationsNow({
      eventType: 'new_booking',
      dedupSeed: 'v5-bk-101',
      cityId: city1.id,
      title: 'New Booking GB-101',
      body: 'Booking created in City 1',
      route: '/customer/bookings',
      directUserIds: [customer.id],
    });
    assert.equal(stats2.sent, 0, 'Duplicate push event must send 0 messages');
    assert.ok(stats2.skippedDuplicate >= 4);

    // Invalid token must now be status === 'invalid'
    const refreshedDevices = await reqJson(baseUrl, '/api/notifications/devices', { sid: sidCust });
    const invalidRow = (refreshedDevices.json.devices as Array<{ status: string; invalidReason: string | null }>).find(
      (d) => d.status === 'invalid'
    );
    assert.ok(invalidRow, 'Unregistered FCM token must be marked invalid');

    // 6. Logout deactivates device token cleanly
    const logoutRes = await reqJson(baseUrl, '/api/auth/logout', {
      method: 'POST',
      sid: sidCust,
      body: { pushToken: 'apns-cust-ios-token-000000000002' },
    });
    assert.equal(logoutRes.status, 200);
    const sidCust2 = await demoStore.createSession(customer.id, ttlMs);
    const afterLogoutDevs = await reqJson(baseUrl, '/api/notifications/devices', { sid: sidCust2 });
    const inactiveCount = (afterLogoutDevs.json.devices as Array<{ status: string }>).filter(
      (d) => d.status === 'inactive'
    ).length;
    assert.equal(inactiveCount, 1, 'Logout must mark supplied token inactive');

    // 7. RBAC: non-admin cannot read /api/admin/push-status or /api/admin/push-logs
    const deniedStatus = await reqJson(baseUrl, '/api/admin/push-status', { sid: sidCity1 });
    assert.equal(deniedStatus.status, 403);
    const adminStatus = await reqJson(baseUrl, '/api/admin/push-status', { sid: sidSuper });
    assert.equal(adminStatus.status, 200);
    const adminLogs = await reqJson(baseUrl, '/api/admin/push-logs', { sid: sidSuper });
    assert.equal(adminLogs.status, 200);
    assert.ok((adminLogs.json.logs as unknown[]).length >= 5);

    // 8. Android App Links & iOS Universal Links verification files valid JSON
    const assetlinks = JSON.parse(fs.readFileSync('public/.well-known/assetlinks.json', 'utf8'));
    assert.equal(assetlinks[0].target.package_name, 'com.gharbondhu.app');
    const aasa = JSON.parse(fs.readFileSync('public/.well-known/apple-app-site-association', 'utf8'));
    assert.ok(aasa.applinks.details[0].appID.endsWith('.com.gharbondhu.app'));

    console.log('✅ v5-push-notifications-and-cancellations.test.ts passed ALL assertions!');
  } finally {
    __setPushTestTransport(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

run().catch((err) => {
  console.error('❌ v5-push-notifications-and-cancellations.test.ts failed:', err);
  process.exit(1);
});
