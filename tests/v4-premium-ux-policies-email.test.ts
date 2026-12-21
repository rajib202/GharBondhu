import assert from 'node:assert/strict';
import http from 'node:http';
import cookieParser from 'cookie-parser';
import express from 'express';
import { SESSION_COOKIE_NAME } from '../server/config.ts';
import { demoStore, initDatabase } from '../server/db/index.ts';
import { attachSession } from '../server/middleware/auth.ts';
import apiRoutes from '../server/routes/api.ts';
import authRoutes from '../server/routes/auth.ts';
import {
  __setEmailTestTransport,
  dispatchMarketplaceEventEmailsNow,
  resolveAdminEmailRecipients,
} from '../server/services/emailNotificationService.ts';
import { __setFirebaseTokenVerifierForTests } from '../server/services/firebaseAdmin.ts';
import { resetPhase3DemoStateForTests } from '../server/services/phase3Service.ts';

function futureIso(daysFromNow: number): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + daysFromNow);
  return d.toISOString().slice(0, 10);
}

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
  opts: { method?: string; sid?: string; body?: unknown; headers?: Record<string, string> } = {}
) {
  const headers: Record<string, string> = {
    'X-Requested-With': 'GharBondhu',
    ...(opts.headers || {}),
  };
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
  return { status: res.status, json, res };
}

async function run() {
  await initDatabase();
  resetPhase3DemoStateForTests();

  const sentEmails: Array<{ to: string; subject: string; text: string }> = [];
  __setEmailTestTransport(async (msg) => {
    sentEmails.push({ to: msg.to, subject: msg.subject, text: msg.text });
  });

  const superAdmin =
    demoStore.users.find((u) => u.role === 'admin') ||
    (await demoStore.createAdmin(
      'V4 Super Admin',
      'v4-super@gharbondhu.invalid',
      '+91 90000 44001',
      'SuperPass@2026'
    ));

  const city1 = demoStore.cities[0];
  const city2 = demoStore.cities.find((c) => c.id !== city1.id) || city1;
  assert.notEqual(city1.id, city2.id, 'Need at least 2 seeded cities for isolation test');
  const area1 = city1.areas[0];
  const area2 = city2.areas[0];
  const service = demoStore.services.find((s) => s.isActive)!;

  const fullPerms = {
    canApproveProviders: true,
    canManagePricing: true,
    canManageComplaints: true,
  };

  const cityAdmin1 = await demoStore.createCityAdmin(superAdmin, {
    fullName: 'City1 Area Manager',
    email: 'v4-city1-admin@example.com',
    phone: '+91 98640 44001',
    cityId: city1.id,
    password: 'Password@123',
    permissions: fullPerms,
  });
  const cityAdmin2 = await demoStore.createCityAdmin(superAdmin, {
    fullName: 'City2 Area Manager',
    email: 'v4-city2-admin@example.com',
    phone: '+91 98640 44002',
    cityId: city2.id,
    password: 'Password@123',
    permissions: fullPerms,
  });

  const customer1 = await demoStore.registerCustomer({
    fullName: 'V4 Customer One',
    email: 'v4-cust1@example.com',
    phone: '9864044101',
    password: 'Password@123',
    city: city1.name,
  });
  const customer2 = await demoStore.registerCustomer({
    fullName: 'V4 Customer Two',
    email: 'v4-cust2@example.com',
    phone: '9864044102',
    password: 'Password@123',
    city: city2.name,
  });

  const partner1 = await demoStore.registerPartner({
    fullName: 'V4 Provider One',
    email: 'v4-pro1@example.com',
    phone: '9864044201',
    password: 'Password@123',
    businessName: 'Assam Pro Care',
    primarySkill: service.category,
    experienceYears: 5,
    serviceArea: area1.name,
    cityId: city1.id,
    serviceAreaIds: [area1.id],
    serviceIds: [service.id],
    idProofType: 'Aadhaar',
    idProofLast4: '1111',
    bio: 'Experienced technician.',
  });
  demoStore.updatePartnerApproval(
    superAdmin,
    partner1.id,
    'approved',
    20,
    [area1.id],
    city1.id,
    'Approved for V4 test'
  );

  const partner2 = await demoStore.registerPartner({
    fullName: 'V4 Provider Two',
    email: 'v4-pro2@example.com',
    phone: '9864044202',
    password: 'Password@123',
    businessName: 'City2 Home Care',
    primarySkill: service.category,
    experienceYears: 4,
    serviceArea: area2.name,
    cityId: city2.id,
    serviceAreaIds: [area2.id],
    serviceIds: [service.id],
    idProofType: 'Aadhaar',
    idProofLast4: '2222',
    bio: 'Second city technician.',
  });
  demoStore.updatePartnerApproval(
    superAdmin,
    partner2.id,
    'approved',
    20,
    [area2.id],
    city2.id,
    'Approved for V4 test'
  );

  const prop1 = demoStore.createProperty(customer1, {
    label: 'V4 Flat 3B',
    cityId: city1.id,
    serviceAreaId: area1.id,
    city: city1.name,
    locality: area1.name,
    addressLine: 'House 12, Main Road',
    pincode: '786001',
    propertyType: 'apartment',
    areaSqft: 1100,
    bedrooms: 2,
    occupancyStatus: 'occupied_self',
    notes: '',
    photoUrl: null,
  });

  const ttlMs = 24 * 60 * 60 * 1000;
  const sidAdmin = await demoStore.createSession(superAdmin.id, ttlMs);
  const sidCity1 = await demoStore.createSession(cityAdmin1.userId, ttlMs);
  const sidCity2 = await demoStore.createSession(cityAdmin2.userId, ttlMs);
  const sidCust1 = await demoStore.createSession(customer1.id, ttlMs);
  const sidCust2 = await demoStore.createSession(customer2.id, ttlMs);
  const sidPro1 = await demoStore.createSession(partner1.id, ttlMs);
  const sidPro2 = await demoStore.createSession(partner2.id, ttlMs);

  const { server, baseUrl } = await makeServer();

  try {
    // 1. Admin SMTP settings RBAC + Password Masking + City-Scoped Email Delivery
    const cityDeniedSmtp = await reqJson(baseUrl, '/api/admin/email-settings', {
      method: 'GET',
      sid: sidCity1,
    });
    assert.equal(cityDeniedSmtp.status, 403, 'city_admin must NOT access Super Admin SMTP settings');

    const saveSmtp = await reqJson(baseUrl, '/api/admin/email-settings', {
      method: 'PUT',
      sid: sidAdmin,
      body: {
        smtpEnabled: true,
        smtpHost: 'smtp.example.invalid',
        smtpPort: 587,
        smtpSecure: false,
        smtpUser: 'mailer@gharbondhu.invalid',
        smtpPass: 'SuperSecretSmtpPassword123',
        fromEmail: 'no-reply@gharbondhu.invalid',
        fromName: 'GharBondhu Test',
      },
    });
    assert.equal(saveSmtp.status, 200);
    const savedSettings = saveSmtp.json.settings as Record<string, unknown>;
    assert.equal(savedSettings.smtpHasPassword, true);
    assert.equal('smtpPassPlain' in savedSettings, false, 'Plaintext SMTP password must NEVER be exposed');
    assert.ok(String(savedSettings.smtpPasswordMasked || '').includes('123'));

    // City-scoped recipient resolution: City1 event MUST notify superAdmin + cityAdmin1, NEVER cityAdmin2
    const recipientsCity1 = await resolveAdminEmailRecipients(city1.id);
    const emailsCity1 = recipientsCity1.map((r) => r.email);
    assert.ok(emailsCity1.includes(superAdmin.email), 'Super Admin must receive city1 alerts');
    assert.ok(emailsCity1.includes(cityAdmin1.email), 'Matching City1 Admin must receive city1 alerts');
    assert.ok(!emailsCity1.includes(cityAdmin2.email), 'City2 Admin must NEVER receive city1 alerts');

    // Dispatch event + verify deduplication prevents duplicate email for same dedupSeed
    sentEmails.length = 0;
    await dispatchMarketplaceEventEmailsNow({
      eventType: 'new_booking',
      dedupSeed: 'v4-test-dedup-1',
      cityId: city1.id,
      subject: 'Test Booking GB-TEST-001',
      lines: ['Service: Test', `City: ${city1.name}`],
      directUserIds: [customer1.id],
    });
    const firstBatchRecipients = sentEmails.map((m) => m.to);
    assert.ok(firstBatchRecipients.includes(customer1.email));
    assert.ok(firstBatchRecipients.includes(cityAdmin1.email));
    assert.ok(firstBatchRecipients.includes(superAdmin.email));
    assert.ok(!firstBatchRecipients.includes(cityAdmin2.email));

    const countBeforeDedup = sentEmails.length;
    await dispatchMarketplaceEventEmailsNow({
      eventType: 'new_booking',
      dedupSeed: 'v4-test-dedup-1',
      cityId: city1.id,
      subject: 'Duplicate Test Booking GB-TEST-001',
      lines: ['Should be deduplicated'],
      directUserIds: [customer1.id],
    });
    assert.equal(sentEmails.length, countBeforeDedup, 'Duplicate dedupSeed must not send twice');

    // 2. Payment Policy Enforcement + Compulsory Advance + Idempotency + Partial Advance Payment
    const payPolicyRes = await reqJson(baseUrl, '/api/admin/payment-policies', {
      method: 'POST',
      sid: sidAdmin,
      body: {
        name: 'V4 Compulsory Advance Policy',
        cityId: city1.id,
        serviceId: service.id,
        advanceType: 'flat',
        advanceValue: 200,
        advanceCompulsory: true,
        payOnSiteAllowed: true,
        upiManualAllowed: true,
        onlineAllowed: false,
        platformFeeFlat: 29,
        platformFeePercent: 0,
        priority: 100,
        isActive: true,
      },
    });
    assert.equal(payPolicyRes.status, 201);
    const createdPayPolicyId = (payPolicyRes.json.rule as { id: number }).id;

    const previewRes = await reqJson(
      baseUrl,
      `/api/payment-policies/preview?cityId=${city1.id}&serviceId=${service.id}&amount=1000`
    );
    assert.equal(previewRes.status, 200);
    const preview = previewRes.json.preview as {
      minimumAdvanceAmount: number;
      advanceCompulsory: boolean;
      platformFeeAmount: number;
      totalPayable: number;
      remainingAfterAdvance: number;
    };
    assert.equal(preview.minimumAdvanceAmount, 200);
    assert.equal(preview.advanceCompulsory, true);
    assert.equal(preview.platformFeeAmount, 29);
    assert.equal(preview.totalPayable, 1029);
    assert.equal(preview.remainingAfterAdvance, 829);

    // Must block pay-on-site without advance reference when advanceCompulsory = true
    const blockedBooking = await reqJson(baseUrl, '/api/customer/bookings', {
      method: 'POST',
      sid: sidCust1,
      body: {
        propertyId: prop1.id,
        serviceId: service.id,
        preferredDate: futureIso(5),
        preferredSlot: 'Morning (9 AM - 12 PM)',
        selectedPaymentMethod: 'cash',
      },
    });
    assert.equal(blockedBooking.status, 400, 'Compulsory advance must block pure cash without advance ref');

    // Idempotent booking creation with X-Idempotency-Key
    const idemKey = 'v4-idem-booking-key-1';
    const bkPayload = {
      propertyId: prop1.id,
      serviceId: service.id,
      preferredDate: futureIso(5),
      preferredSlot: 'Morning (9 AM - 12 PM)',
      selectedPaymentMethod: 'upi_manual',
      advancePaymentReference: 'UPI-ADV-991001',
    };
    const create1 = await reqJson(baseUrl, '/api/customer/bookings', {
      method: 'POST',
      sid: sidCust1,
      headers: { 'X-Idempotency-Key': idemKey },
      body: bkPayload,
    });
    assert.equal(create1.status, 201);
    const createdBk = create1.json.booking as { id: number; bookingCode: string; platformFeeAmount: number };
    assert.equal(createdBk.platformFeeAmount, 29);

    const create2 = await reqJson(baseUrl, '/api/customer/bookings', {
      method: 'POST',
      sid: sidCust1,
      headers: { 'X-Idempotency-Key': idemKey },
      body: bkPayload,
    });
    assert.equal(create2.status, 201, 'Repeated idempotency key should return existing booking');
    assert.equal((create2.json.booking as { id: number }).id, createdBk.id);

    // Clean up compulsory advance policy so later unpaid booking cancellation test works without advance
    await reqJson(baseUrl, `/api/admin/payment-policies/${createdPayPolicyId}`, {
      method: 'DELETE',
      sid: sidAdmin,
    });

    // Verify customer's partial advance invoice
    const custDash = await reqJson(baseUrl, '/api/customer/overview', { sid: sidCust1 });
    const inv1 = (custDash.json.invoices as Array<{ id: number; bookingId: number; status: string }>).find(
      (i) => i.bookingId === createdBk.id
    );
    assert.ok(inv1, 'Invoice must exist for booking');
    const submitPartial = await reqJson(baseUrl, `/api/customer/invoices/${inv1!.id}/pay`, {
      method: 'POST',
      sid: sidCust1,
      body: {
        method: 'upi_manual',
        utrOrReference: 'UPI-ADV-991001',
        amount: 200,
      },
    });
    assert.equal(submitPartial.status, 200);
    const submittedInv = submitPartial.json.invoice as { payments: Array<{ id: number }> };
    const payId = submittedInv.payments[submittedInv.payments.length - 1].id;
    const verifyPay = await reqJson(
      baseUrl,
      `/api/admin/invoices/${inv1!.id}/payments/${payId}/verify`,
      {
        method: 'POST',
        sid: sidCity1,
        body: { approve: true, notes: 'Verified advance ₹200' },
      }
    );
    assert.equal(verifyPay.status, 200);

    // 3. Structured Customer Cancellation & Provider Unable-to-Fulfil Workflow
    const assign1 = await reqJson(baseUrl, `/api/admin/bookings/${createdBk.id}/assign`, {
      method: 'POST',
      sid: sidCity1,
      body: { partnerId: partner1.id },
    });
    assert.equal(assign1.status, 200);

    // Wrong provider in another city must be forbidden
    const wrongProCancel = await reqJson(baseUrl, `/api/partner/jobs/${createdBk.id}/cancel`, {
      method: 'POST',
      sid: sidPro2,
      body: { reasonCode: 'medical_emergency', reasonText: 'Cannot make it' },
    });
    assert.equal(wrongProCancel.status, 403);

    // Assigned partner1 cancels via Provider Unable-to-Fulfil
    sentEmails.length = 0;
    const proCancel = await reqJson(baseUrl, `/api/partner/jobs/${createdBk.id}/cancel`, {
      method: 'POST',
      sid: sidPro1,
      body: { reasonCode: 'equipment_breakdown', reasonText: 'Diagnostic pump failed en route.' },
    });
    assert.equal(proCancel.status, 200);
    const proCancelEvent = proCancel.json.event as {
      feeApplied: number;
      refundAmount: number;
      cancelledByRole: string;
    };
    assert.equal(proCancelEvent.cancelledByRole, 'partner');
    assert.equal(proCancelEvent.feeApplied, 0, 'Customer must NEVER be charged a fee when provider cannot fulfil');
    assert.equal(proCancelEvent.refundAmount, 200, 'Customer verified advance must be 100% refunded');

    // Duplicate cancel on already cancelled booking must fail cleanly with 409 Conflict
    const dupCancel = await reqJson(baseUrl, `/api/customer/bookings/${createdBk.id}/cancel`, {
      method: 'POST',
      sid: sidCust1,
      body: { reasonCode: 'schedule_changed', reasonText: 'No longer needed' },
    });
    assert.equal(dupCancel.status, 409);

    // 4. Unpaid Confirmed Booking Late Cancellation -> Customer Liability + Admin Waive
    const strictCancelRule = await reqJson(baseUrl, '/api/admin/cancellation-policies', {
      method: 'POST',
      sid: sidAdmin,
      body: {
        ruleKey: 'V4_STRICT_ACCEPTED',
        name: 'V4 Accepted Late Cancel Fee',
        appliesToStatus: 'Accepted',
        cityId: city1.id,
        freeWindowHours: 48,
        minHoursBefore: 0,
        feeType: 'flat',
        flatFee: 150,
        feePercent: 0,
        refundPercent: 100,
        providerCompensationPercent: 50,
        priority: 90,
        isActive: true,
        description: '₹150 late fee within 48h after acceptance',
      },
    });
    assert.equal(strictCancelRule.status, 201);

    const unpaidBkRes = await reqJson(baseUrl, '/api/customer/bookings', {
      method: 'POST',
      sid: sidCust1,
      body: {
        propertyId: prop1.id,
        serviceId: service.id,
        preferredDate: futureIso(1), // 24h away -> inside 48h late window!
        preferredSlot: 'Morning (9 AM - 12 PM)',
        selectedPaymentMethod: 'cash',
      },
    });
    assert.equal(unpaidBkRes.status, 201);
    const unpaidBkId = (unpaidBkRes.json.booking as { id: number }).id;

    await reqJson(baseUrl, `/api/admin/bookings/${unpaidBkId}/assign`, {
      method: 'POST',
      sid: sidCity1,
      body: { partnerId: partner1.id },
    });
    await reqJson(baseUrl, `/api/partner/jobs/${unpaidBkId}/accept`, {
      method: 'POST',
      sid: sidPro1,
      body: {},
    });

    // Structured 'other' without explanation (<5 chars) must fail validation
    const badReasonRes = await reqJson(baseUrl, `/api/customer/bookings/${unpaidBkId}/cancel`, {
      method: 'POST',
      sid: sidCust1,
      body: { reasonCode: 'other', reasonText: 'no' },
    });
    assert.equal(badReasonRes.status, 400);

    // Valid structured cancel creates unpaid liability record (₹150)
    const lateCancelRes = await reqJson(baseUrl, `/api/customer/bookings/${unpaidBkId}/cancel`, {
      method: 'POST',
      sid: sidCust1,
      body: { reasonCode: 'travel_or_unavailable', reasonText: 'Urgent travel out of town' },
    });
    assert.equal(lateCancelRes.status, 200);
    const lateEv = lateCancelRes.json.event as { feeApplied: number };
    assert.equal(lateEv.feeApplied, 150);

    const liabList = await reqJson(baseUrl, '/api/cancellation-liabilities', { sid: sidCust1 });
    assert.equal(liabList.status, 200);
    const createdLiab = (liabList.json.liabilities as Array<{ id: number; bookingId: number; status: string }>).find(
      (l) => l.bookingId === unpaidBkId
    );
    assert.ok(createdLiab, 'Unpaid booking late cancellation must create a cancellation liability');

    // Cross-city City2 Admin CANNOT waive City1 liability
    const crossCityWaive = await reqJson(
      baseUrl,
      `/api/admin/cancellation-liabilities/${createdLiab!.id}/waive`,
      {
        method: 'POST',
        sid: sidCity2,
        body: { waiverReason: 'Cross-city test' },
      }
    );
    assert.equal(crossCityWaive.status, 403);

    // City1 Admin CAN waive City1 liability
    const city1Waive = await reqJson(
      baseUrl,
      `/api/admin/cancellation-liabilities/${createdLiab!.id}/waive`,
      {
        method: 'POST',
        sid: sidCity1,
        body: { waiverReason: 'Customer medical travel exception' },
      }
    );
    assert.equal(city1Waive.status, 200);
    assert.equal((city1Waive.json.liability as { status: string }).status, 'waived');

    // 5. Role-Scoped Live Search (/api/customer/search & /api/admin/search)
    const cust1Search = await reqJson(
      baseUrl,
      `/api/customer/search?q=${encodeURIComponent(createdBk.bookingCode)}`,
      { sid: sidCust1 }
    );
    assert.equal(cust1Search.status, 200);
    assert.equal((cust1Search.json.bookings as unknown[]).length, 1);

    const cust2Search = await reqJson(
      baseUrl,
      `/api/customer/search?q=${encodeURIComponent(createdBk.bookingCode)}`,
      { sid: sidCust2 }
    );
    assert.equal(cust2Search.status, 200);
    assert.equal((cust2Search.json.bookings as unknown[]).length, 0, 'Customer2 must not see Customer1 booking in search');

    const city2AdminSearch = await reqJson(
      baseUrl,
      `/api/admin/search?q=${encodeURIComponent(createdBk.bookingCode)}`,
      { sid: sidCity2 }
    );
    assert.equal(city2AdminSearch.status, 200);
    assert.equal(
      (city2AdminSearch.json.bookings as unknown[]).length,
      0,
      'City2 Admin search must strictly isolate City1 bookings'
    );

    const city1AdminSearch = await reqJson(
      baseUrl,
      `/api/admin/search?q=${encodeURIComponent(createdBk.bookingCode)}`,
      { sid: sidCity1 }
    );
    assert.equal(city1AdminSearch.status, 200);
    assert.equal((city1AdminSearch.json.bookings as unknown[]).length, 1);

    // 6. OTP/Firebase Verified Customer Password Reset
    __setFirebaseTokenVerifierForTests(async () => ({
      uid: 'fb-v4-reset-uid',
      email: null,
      emailVerified: false,
      phoneNumber: '+919864044101',
      name: 'V4 Customer One',
      provider: 'firebase_phone',
      authTime: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    }));
    const resetRes = await reqJson(baseUrl, '/api/auth/password/reset', {
      method: 'POST',
      body: {
        phone: '9864044101',
        newPassword: 'NewStrongPassword@2026',
        firebaseIdToken: 'fake-firebase-id-token-for-reset-test-123456',
      },
    });
    assert.equal(resetRes.status, 200);

    // Confirm login works with new password
    const loginNew = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: {
        email: '9864044101',
        password: 'NewStrongPassword@2026',
      },
    });
    assert.equal(loginNew.status, 200);

    console.log('✅ v4-premium-ux-policies-email.test.ts passed all assertions.');
  } finally {
    __setEmailTestTransport(null);
    __setFirebaseTokenVerifierForTests(null);
    server.close();
  }
}

run().catch((err) => {
  console.error('❌ v4-premium-ux-policies-email.test.ts failed:', err);
  process.exit(1);
});
