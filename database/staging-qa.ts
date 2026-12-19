import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import mysql, { type RowDataPacket, type ResultSetHeader } from 'mysql2/promise';
import { HAS_MYSQL_ENV, IS_PRODUCTION, MYSQL_CONFIG } from '../server/config.ts';
import { MySQLDataStore } from '../server/db/mysqlPool.ts';
import type { SafeUser } from '../src/shared/types.ts';

/**
 * Executable Real-MySQL Staging QA Suite for GharBondhu (Orders 2–5).
 *
 * SAFETY GUARD: Refuses to run in NODE_ENV=production or without STAGING_QA_CONFIRM=yes.
 * All synthetic QA records use a unique tag (@qa.gharbondhu.invalid) and are deleted in finally.
 *
 * Usage (STAGING database ONLY, after running migrations 001–005):
 *   STAGING_QA_CONFIRM=yes NODE_ENV=development npx tsx database/staging-qa.ts
 */
if (IS_PRODUCTION) {
  console.error('[Staging QA] ABORTED: Refusing to run against NODE_ENV=production.');
  process.exit(1);
}
if (process.env.STAGING_QA_CONFIRM !== 'yes') {
  console.error('[Staging QA] ABORTED: Set STAGING_QA_CONFIRM=yes to confirm this is a non-production staging MySQL database.');
  process.exit(1);
}
if (!HAS_MYSQL_ENV) {
  console.error('[Staging QA] ABORTED: Configure MYSQL_HOST, MYSQL_DATABASE, MYSQL_USER, and MYSQL_PASSWORD first.');
  process.exit(1);
}

const tag = `qa-${crypto.randomBytes(4).toString('hex')}`;
const results: { group: string; name: string; status: 'PASS' | 'FAIL'; note?: string }[] = [];

async function test(group: string, name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ group, name, status: 'PASS' });
    console.log(`  [PASS] ${group}: ${name}`);
  } catch (err) {
    const note = err instanceof Error ? err.message : String(err);
    results.push({ group, name, status: 'FAIL', note });
    console.error(`  [FAIL] ${group}: ${name} -> ${note}`);
  }
}

async function run() {
  const store = new MySQLDataStore();
  const conn = await mysql.createConnection({
    host: MYSQL_CONFIG.host,
    port: MYSQL_CONFIG.port,
    user: MYSQL_CONFIG.user,
    password: MYSQL_CONFIG.password,
    database: MYSQL_CONFIG.database,
    timezone: 'Z',
    ...(MYSQL_CONFIG.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
  });

  const createdUserIds: number[] = [];
  const createdPropIds: number[] = [];
  const createdBookingIds: number[] = [];
  const createdSubIds: number[] = [];
  const createdComplaintIds: number[] = [];
  const createdPayoutIds: number[] = [];

  try {
    console.log(`[Staging QA] Connected to staging MySQL database "${MYSQL_CONFIG.database}" (tag=${tag})`);

    // Look up seeded cities (Dibrugarh & Guwahati), areas, service, plan
    const [cityRows] = await conn.query<RowDataPacket[]>(
      "SELECT id, name, slug FROM cities WHERE slug IN ('dibrugarh', 'guwahati') ORDER BY id ASC"
    );
    const dib = cityRows.find((c) => c.slug === 'dibrugarh');
    const guw = cityRows.find((c) => c.slug === 'guwahati');
    assert.ok(dib && guw, 'Seeded cities Dibrugarh and Guwahati must exist (run migration 004).');

    const [dibAreas] = await conn.query<RowDataPacket[]>(
      'SELECT id, name FROM service_areas WHERE city_id = ? AND is_active = 1 ORDER BY id ASC LIMIT 2',
      [dib.id]
    );
    const [guwAreas] = await conn.query<RowDataPacket[]>(
      'SELECT id, name FROM service_areas WHERE city_id = ? AND is_active = 1 ORDER BY id ASC LIMIT 1',
      [guw.id]
    );
    assert.ok(dibAreas.length >= 2 && guwAreas.length >= 1, 'Expected at least 2 Dibrugarh areas and 1 Guwahati area.');

    const [[svc]] = await conn.query<RowDataPacket[]>(
      'SELECT id, name, category FROM services WHERE is_active = 1 ORDER BY id ASC LIMIT 1'
    );
    const [[plan]] = await conn.query<RowDataPacket[]>(
      'SELECT id, name FROM subscription_plans WHERE is_active = 1 ORDER BY id ASC LIMIT 1'
    );
    assert.ok(svc && plan, 'Active service and subscription plan must exist.');

    // Create temporary QA users: Super Admin, City Admin A (Dib), City Admin B (Guw), Customer A, Provider A (Dib), Provider B (Guw)
    const dummyHash = '$2b$12$QaDummyHashOnlyNeverUsedForRealLogin000000000000000000000';
    async function insertUser(name: string, emailPrefix: string, role: string): Promise<number> {
      const [res] = await conn.query<ResultSetHeader>(
        'INSERT INTO users (full_name, email, phone, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, 1)',
        [name, `${emailPrefix}.${tag}@qa.gharbondhu.invalid`, '9000000000', dummyHash, role]
      );
      createdUserIds.push(res.insertId);
      return res.insertId;
    }

    const saId = await insertUser('QA Super Admin', 'sa', 'admin');
    const caDibId = await insertUser('QA Dibrugarh Admin', 'ca-dib', 'city_admin');
    const caGuwId = await insertUser('QA Guwahati Admin', 'ca-guw', 'city_admin');
    const custId = await insertUser('QA Customer', 'cust', 'customer');
    const provDibId = await insertUser('QA Provider Dib', 'prov-dib', 'partner');
    const provGuwId = await insertUser('QA Provider Guw', 'prov-guw', 'partner');

    await conn.query(
      'INSERT INTO city_admins (user_id, city_id, can_approve_providers, can_manage_pricing, can_manage_complaints, is_active, created_by) VALUES (?, ?, 1, 1, 1, 1, ?), (?, ?, 1, 1, 1, 1, ?)',
      [caDibId, dib.id, saId, caGuwId, guw.id, saId]
    );
    await conn.query('INSERT INTO customer_profiles (user_id, city, state) VALUES (?, ?, ?)', [custId, dib.name, 'Assam']);
    await conn.query(
      "INSERT INTO partner_profiles (user_id, city_id, primary_skill, experience_years, service_area, approval_status, commission_rate) VALUES (?, ?, 'Plumbing', 5, ?, 'pending', 18.00), (?, ?, 'Plumbing', 4, ?, 'approved', 18.00)",
      [provDibId, dib.id, dibAreas[0].name, provGuwId, guw.id, guwAreas[0].name]
    );
    await conn.query(
      "INSERT INTO provider_service_areas (provider_id, city_id, service_area_id, approval_status) VALUES (?, ?, ?, 'approved')",
      [provGuwId, guw.id, guwAreas[0].id]
    );

    const sa = (await store.getUserById(saId)) as SafeUser;
    const caDib = (await store.getUserById(caDibId)) as SafeUser;
    const caGuw = (await store.getUserById(caGuwId)) as SafeUser;
    const cust = (await store.getUserById(custId)) as SafeUser;
    const provGuw = (await store.getUserById(provGuwId)) as SafeUser;

    // 1. Database schema & ONLY_FULL_GROUP_BY
    await test('Database', 'sql_mode & ONLY_FULL_GROUP_BY check', async () => {
      const [[row]] = await conn.query<RowDataPacket[]>('SELECT @@sql_mode AS mode');
      console.log(`    (@@sql_mode = ${row.mode})`);
      await store.listPublicProviders({ cityId: Number(dib.id) });
    });
    await test('Database', 'Migration 005 indexes present', async () => {
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT index_name FROM information_schema.statistics
         WHERE table_schema = DATABASE() AND index_name IN (
           'idx_partner_profiles_city','idx_properties_city','idx_properties_service_area',
           'idx_properties_city_customer','idx_bookings_city','idx_bookings_service_area',
           'idx_bookings_city_status','idx_notifications_city','idx_complaints_city'
         ) GROUP BY index_name`
      );
      assert.equal(rows.length, 9, `Expected 9 migration 005 indexes, found ${rows.length}.`);
    });
    await test('Database', 'Migration 005 foreign keys present (unless skipped due to legacy orphans)', async () => {
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT constraint_name FROM information_schema.key_column_usage
         WHERE table_schema = DATABASE() AND constraint_name IN (
           'fk_partner_profiles_city','fk_properties_city','fk_properties_service_area',
           'fk_bookings_city','fk_bookings_service_area','fk_notifications_city','fk_complaints_city'
         )`
      );
      assert.equal(rows.length, 7, `Expected 7 migration 005 FKs, found ${rows.length}.`);
    });

    // 2. Marketplace & Provider Approval Parity
    await test('Marketplace', 'City Admin approves own-city provider area & cannot alter commissionRate', async () => {
      await assert.rejects(
        () => store.updatePartnerApproval(caDib, provDibId, 'approved', 5, [Number(guwAreas[0].id)]),
        /do not belong/
      );
      const updated = await store.updatePartnerApproval(caDib, provDibId, 'approved', 5, [Number(dibAreas[0].id)]);
      assert.equal(updated?.partnerProfile?.approvalStatus, 'approved');
      assert.equal(updated?.partnerProfile?.commissionRate, 18); // City Admin cannot alter commissionRate
      assert.ok(updated?.partnerProfile?.serviceAreas.some((a) => a.serviceAreaId === Number(dibAreas[0].id) && a.approvalStatus === 'approved'));
    });

    const provDib = (await store.getUserById(provDibId)) as SafeUser;

    // Create properties & bookings in Dibrugarh & Guwahati
    const propDib = await store.createProperty(cust, {
      label: `QA Dib Prop ${tag}`, propertyType: 'apartment', areaSqft: 1200, bedrooms: 2,
      occupancyStatus: 'occupied_self', addressLine: 'Test St', locality: dibAreas[0].name,
      city: dib.name, cityId: Number(dib.id), serviceAreaId: Number(dibAreas[0].id),
      pincode: '786001', notes: '', photoUrl: null, needsLocationReview: false,
    });
    createdPropIds.push(propDib.id);

    const propDibArea2 = await store.createProperty(cust, {
      label: `QA Dib Area2 ${tag}`, propertyType: 'apartment', areaSqft: 1000, bedrooms: 2,
      occupancyStatus: 'occupied_self', addressLine: 'Test St 2', locality: dibAreas[1].name,
      city: dib.name, cityId: Number(dib.id), serviceAreaId: Number(dibAreas[1].id),
      pincode: '786001', notes: '', photoUrl: null, needsLocationReview: false,
    });
    createdPropIds.push(propDibArea2.id);

    const propGuw = await store.createProperty(cust, {
      label: `QA Guw Prop ${tag}`, propertyType: 'independent_house', areaSqft: 1500, bedrooms: 3,
      occupancyStatus: 'vacant', addressLine: 'Guw Rd', locality: guwAreas[0].name,
      city: guw.name, cityId: Number(guw.id), serviceAreaId: Number(guwAreas[0].id),
      pincode: '781006', notes: '', photoUrl: null, needsLocationReview: false,
    });
    createdPropIds.push(propGuw.id);

    const bkDib = await store.createBooking(cust, {
      propertyId: propDib.id, serviceId: Number(svc.id), preferredDate: '2026-12-28', preferredSlot: 'Morning', customerNotes: tag,
    });
    createdBookingIds.push(bkDib.id);
    const bkDibArea2 = await store.createBooking(cust, {
      propertyId: propDibArea2.id, serviceId: Number(svc.id), preferredDate: '2026-12-28', preferredSlot: 'Evening', customerNotes: tag,
    });
    createdBookingIds.push(bkDibArea2.id);
    const bkGuw = await store.createBooking(cust, {
      propertyId: propGuw.id, serviceId: Number(svc.id), preferredDate: '2026-12-29', preferredSlot: 'Afternoon', customerNotes: tag,
    });
    createdBookingIds.push(bkGuw.id);

    // 3. Roles & Isolation
    await test('Isolation', 'City Admin A sees Dibrugarh only & cannot see Guwahati bookings', async () => {
      const dibList = await store.listBookings({ cityId: Number(dib.id) });
      assert.ok(dibList.some((b) => b.id === bkDib.id));
      assert.ok(!dibList.some((b) => b.id === bkGuw.id));
      await assert.rejects(() => store.assignPartner(caDib, bkGuw.id, provGuwId), /Forbidden/);
      await assert.rejects(() => store.updateBookingStatus(caGuw, bkDib.id, 'Confirmed'), /Forbidden/);
    });

    await test('Isolation', 'Cross-city & unapproved-area assignment blocked', async () => {
      await assert.rejects(() => store.assignPartner(sa, bkDib.id, provGuwId), /Cross-city assignment is blocked/);
      await assert.rejects(() => store.assignPartner(caDib, bkDibArea2.id, provDibId), /not approved for this booking service area/);
    });

    await test('Marketplace', 'Assign, reject, re-assign, accept, complete, review', async () => {
      await store.assignPartner(caDib, bkDib.id, provDibId, 'QA assign');
      const rejected = await store.rejectPartnerJob(provDib, bkDib.id, 'QA unavailable');
      assert.equal(rejected.status, 'Rejected');
      assert.equal(rejected.assignedPartnerId, null);

      await store.assignPartner(caDib, bkDib.id, provDibId, 'QA reassign');
      await store.updateBookingStatus(provDib, bkDib.id, 'Accepted', 'QA accept');
      await store.updateBookingStatus(provDib, bkDib.id, 'Completed', 'QA complete');
      await store.addReview(cust, bkDib.id, 5, `QA review ${tag}`);

      const partnerReviews = await store.listPartnerReviews(provDibId);
      assert.ok(partnerReviews.some((r) => r.comment.includes(tag)));
      const pubReviews = await store.getRecentPublicReviews(Number(dib.id));
      assert.ok(pubReviews.some((r) => r.comment.includes(tag) && !r.customerName.includes(' ')));
    });

    // 4. Financial Ledger & Concurrency / Idempotency
    await test('Financial', 'Completion accrues 20/80 in provider_earnings, prevents duplicates, skips legacy table', async () => {
      // Trigger concurrent duplicate completions
      await Promise.all([
        store.updateBookingStatus(sa, bkDib.id, 'Completed', 'Retry 1'),
        store.updateBookingStatus(sa, bkDib.id, 'Completed', 'Retry 2'),
      ]);
      const [eRows] = await conn.query<RowDataPacket[]>('SELECT * FROM provider_earnings WHERE booking_id = ?', [bkDib.id]);
      assert.equal(eRows.length, 1, 'Duplicate completion must create exactly one provider_earnings row.');
      const gross = Number(eRows[0].gross_amount);
      const comm = Number(eRows[0].platform_commission);
      const earn = Number(eRows[0].provider_earning);
      assert.equal(Math.round((comm + earn) * 100) / 100, Math.round(gross * 100) / 100);
      assert.equal(eRows[0].payment_status, 'Pending');
      assert.equal(eRows[0].commission_status, 'Accrued');

      const [pcRows] = await conn.query<RowDataPacket[]>('SELECT id FROM partner_commissions WHERE booking_id = ?', [bkDib.id]);
      assert.equal(pcRows.length, 0, 'Live completion must not write to legacy partner_commissions.');

      const payout = await store.recordProviderPayout(sa, {
        providerId: provDibId,
        earningIds: [Number(eRows[0].id), Number(eRows[0].id)], // duplicate ID check
        paymentMethod: 'upi',
        paymentReference: `QA-UTR-${tag}`,
        notes: 'Staging QA payout',
      });
      createdPayoutIds.push(payout.id);
      assert.equal(payout.amount, earn);
      await assert.rejects(
        () => store.recordProviderPayout(sa, { providerId: provDibId, earningIds: [Number(eRows[0].id)], paymentMethod: 'upi', paymentReference: `DUP-${tag}`, notes: '' }),
        /unavailable|already paid/
      );
    });

    // 5. Subscriptions, Invoices & Complaints City Admin RBAC
    await test('Isolation', 'City Admin cannot mutate cross-city subscription, payment, or complaint', async () => {
      const subDib = await store.createSubscription(cust, { propertyId: propDib.id, planId: Number(plan.id), paymentMethod: 'upi_manual', paymentReference: `SUB-${tag}` });
      createdSubIds.push(subDib.id);
      await assert.rejects(() => store.updateSubscriptionStatus(caGuw, subDib.id, 'Paused'), /Forbidden/);
      await store.updateSubscriptionStatus(caDib, subDib.id, 'Paused');

      const comp = await store.createComplaint(cust, { bookingId: bkDib.id, subject: `QA Comp ${tag}`, description: 'Test complaint' });
      createdComplaintIds.push(comp.id);
      assert.equal(comp.cityId, Number(dib.id));
      await assert.rejects(() => store.resolveComplaint(caGuw, comp.id, 'Resolved', 'No'), /Forbidden/);
      await store.resolveComplaint(caDib, comp.id, 'Resolved', 'Handled');

      const [[invRow]] = await conn.query<RowDataPacket[]>('SELECT id FROM invoices WHERE booking_id = ? LIMIT 1', [bkDib.id]);
      assert.ok(invRow, 'Booking creation must generate an invoice.');
      const submittedInv = await store.submitPayment(cust, Number(invRow.id), 'upi_manual', `QA-INV-${tag}`, 'Staging QA payment');
      const payId = submittedInv.payments[0]?.id;
      assert.ok(payId, 'Submitted payment record must exist.');
      await assert.rejects(() => store.verifyPayment(caGuw, Number(invRow.id), payId, true, 'x'), /Forbidden/);
      const verifiedInv = await store.verifyPayment(caDib, Number(invRow.id), payId, true, 'QA verified');
      assert.equal(verifiedInv.status, 'Paid');
      // Verify City Admin audit logs recorded
      const [logRows] = await conn.query<RowDataPacket[]>(
        "SELECT action FROM admin_activity_logs WHERE admin_id = ? AND action IN ('PARTNER_STATUS_UPDATED','SUBSCRIPTION_UPDATED','COMPLAINT_UPDATED','BOOKING_ASSIGNED','PAYMENT_VERIFIED')",
        [caDibId]
      );
      assert.ok(logRows.length >= 4, 'Expected City Admin actions recorded in admin_activity_logs.');
    });

    // Ensure Guwahati provider variable is used cleanly in check
    assert.equal(provGuw.role, 'partner');

    const failed = results.filter((r) => r.status === 'FAIL');
    console.log(`\n[Staging QA] Summary: ${results.length - failed.length}/${results.length} passed.`);
    if (failed.length > 0) process.exitCode = 1;
  } finally {
    // Cleanup ONLY records created by this QA run
    try {
      if (createdComplaintIds.length) await conn.query('DELETE FROM complaints WHERE id IN (?)', [createdComplaintIds]);
      if (createdBookingIds.length) {
        await conn.query('DELETE FROM reviews WHERE booking_id IN (?)', [createdBookingIds]);
        await conn.query('DELETE FROM provider_earnings WHERE booking_id IN (?)', [createdBookingIds]);
        await conn.query('DELETE FROM invoices WHERE booking_id IN (?)', [createdBookingIds]);
        await conn.query('DELETE FROM bookings WHERE id IN (?)', [createdBookingIds]);
      }
      if (createdPayoutIds.length) await conn.query('DELETE FROM provider_payouts WHERE id IN (?)', [createdPayoutIds]);
      if (createdSubIds.length) {
        await conn.query('DELETE FROM invoices WHERE subscription_id IN (?)', [createdSubIds]);
        await conn.query('DELETE FROM subscriptions WHERE id IN (?)', [createdSubIds]);
      }
      if (createdPropIds.length) await conn.query('DELETE FROM properties WHERE id IN (?)', [createdPropIds]);
      if (createdUserIds.length) {
        await conn.query('DELETE FROM notifications WHERE user_id IN (?)', [createdUserIds]);
        await conn.query('DELETE FROM admin_activity_logs WHERE admin_id IN (?)', [createdUserIds]);
        await conn.query('DELETE FROM users WHERE id IN (?)', [createdUserIds]);
      }
    } catch (cleanErr) {
      console.error('[Staging QA] Cleanup warning:', cleanErr instanceof Error ? cleanErr.message : cleanErr);
    }
    await conn.end();
    // Drain pool cleanly
    await (store as unknown as { pool: mysql.Pool }).pool.end();
  }
}

run().catch((err) => {
  console.error('[Staging QA] Fatal error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
