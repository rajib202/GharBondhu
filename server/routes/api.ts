import fs from 'fs';
import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  BOOKING_STATUS_FLOW,
  type BookingStatus,
  type ComplaintStatus,
  type InspectionCondition,
  type PartnerApprovalStatus,
  type PaymentMethod,
  type SubscriptionStatus,
} from '../../src/shared/types.ts';
import { BUSINESS_CONFIG, safeUploadPath } from '../config.ts';
import { checkDatabaseHealth, demoStore, getDataMode, mysqlStore } from '../db/index.ts';
import { type AuthRequest, requireAuth, requireRole } from '../middleware/auth.ts';
import { uploadImage } from '../middleware/upload.ts';
import { translateDatabaseError } from '../utils/errors.ts';

const router = Router();

function fail(res: Response, _fallbackStatus: number, err: unknown) {
  const mapped = translateDatabaseError(err);
  return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
}

function asId(val: string): number | null {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// ---------- Public Health & Catalog ----------
router.get('/health', async (_req, res) => {
  const health = await checkDatabaseHealth();
  res.status(health.ok ? 200 : 503).json({
    ok: health.ok,
    dataMode: health.dataMode,
    mysqlConnected: health.mysqlConnected,
    city: 'Dibrugarh, Assam',
  });
});

router.get('/catalog', async (_req, res) => {
  const services = mysqlStore
    ? await mysqlStore.listServices(false)
    : demoStore.services.filter((s) => s.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
  const plans = mysqlStore
    ? await mysqlStore.listPlans()
    : demoStore.plans.filter((p) => p.isActive);
  res.json({
    dataMode: getDataMode(),
    services,
    plans,
    whatsappNumber: BUSINESS_CONFIG.whatsappNumber,
    upiId: BUSINESS_CONFIG.upiId,
    upiMerchantName: BUSINESS_CONFIG.upiMerchantName,
  });
});

// ---------- Authenticated File Serving (Path Traversal Safe) ----------
router.get('/uploads/:filename', requireAuth, (req: AuthRequest, res) => {
  const resolved = safeUploadPath(String(req.params.filename || ''));
  if (!resolved || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'File not found.' });
  }
  res.setHeader('Cache-Control', 'private, no-store');
  return res.sendFile(resolved);
});

// ---------- Upload Single Photo (authenticated users) ----------
router.post('/upload-photo', requireAuth, uploadImage.single('photo'), (req: AuthRequest, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please select a valid JPG, PNG, or WebP image (max 5 MB).' });
  }
  return res.status(201).json({ url: `/api/uploads/${req.file.filename}` });
});

// ---------- Notifications (all signed-in users, strictly own records) ----------
router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  const items = mysqlStore
    ? await mysqlStore.listNotifications(req.user!.id)
    : demoStore.notifications.filter((n) => n.userId === req.user!.id);
  res.json({ notifications: items });
});

router.post('/notifications/mark-read', requireAuth, async (req: AuthRequest, res) => {
  const id = req.body?.id ? Number(req.body.id) : undefined;
  if (mysqlStore) {
    await mysqlStore.markNotificationRead(req.user!.id, id);
  } else {
    demoStore.notifications.forEach((n) => {
      if (n.userId === req.user!.id && (!id || n.id === id)) n.isRead = true;
    });
  }
  res.json({ ok: true });
});

// ---------- Customer Routes ----------
const propertySchema = z.object({
  label: z.string().trim().min(2).max(120),
  propertyType: z.enum(['independent_house', 'apartment', 'duplex', 'commercial', 'vacant_plot']),
  areaSqft: z.coerce.number().int().min(100).max(200000),
  bedrooms: z.coerce.number().int().min(0).max(25),
  occupancyStatus: z.enum(['occupied_self', 'rented', 'vacant']),
  addressLine: z.string().trim().min(4).max(255),
  locality: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80).default('Dibrugarh'),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit Indian pincode'),
  notes: z.string().trim().max(500).default(''),
  photoUrl: z.string().trim().max(255).nullable().optional(),
});

router.get('/customer/overview', requireRole('customer'), async (req: AuthRequest, res) => {
  const uid = req.user!.id;
  const [properties, bookings, subscriptions, inspections, invoices, complaints, notifications] = mysqlStore
    ? await Promise.all([
        mysqlStore.listProperties(uid),
        mysqlStore.listBookings({ customerId: uid }),
        mysqlStore.listSubscriptions(uid),
        mysqlStore.listInspections({ customerId: uid }),
        mysqlStore.listInvoices(uid),
        mysqlStore.listComplaints(uid),
        mysqlStore.listNotifications(uid),
      ])
    : [
        demoStore.properties.filter((p) => p.customerId === uid),
        demoStore.bookings.filter((b) => b.customerId === uid),
        demoStore.subscriptions.filter((s) => s.customerId === uid),
        demoStore.inspections.filter((r) => r.customerId === uid),
        demoStore.invoices.filter((i) => i.customerId === uid),
        demoStore.complaints.filter((c) => c.customerId === uid),
        demoStore.notifications.filter((n) => n.userId === uid),
      ];
  res.json({ properties, bookings, subscriptions, inspections, invoices, complaints, notifications });
});

router.post('/customer/properties', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const parsed = propertySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid property details.' });
    const data = { ...parsed.data, photoUrl: parsed.data.photoUrl || null };
    const created = mysqlStore
      ? await mysqlStore.createProperty(req.user!, data)
      : demoStore.createProperty(req.user!, data);
    res.status(201).json({ property: created });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.get('/customer/properties/:id', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid property ID.' });
    const list = mysqlStore
      ? await mysqlStore.listProperties(req.user!.id)
      : demoStore.properties.filter((p) => p.customerId === req.user!.id);
    const property = list.find((p) => p.id === id);
    if (!property) return res.status(404).json({ error: 'Property not found.' });
    res.json({ property });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.put('/customer/properties/:id', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid property ID.' });
    const parsed = propertySchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid property details.' });
    const updated = mysqlStore
      ? await mysqlStore.updateProperty(req.user!, id, parsed.data)
      : demoStore.updateProperty(req.user!, id, parsed.data);
    if (!updated) return res.status(404).json({ error: 'Property not found.' });
    res.json({ property: updated });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.delete('/customer/properties/:id', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid property ID.' });
    const deleted = mysqlStore
      ? await mysqlStore.deleteProperty(req.user!, id)
      : demoStore.deleteProperty(req.user!, id);
    if (!deleted) return res.status(404).json({ error: 'Property not found.' });
    res.json({ ok: true });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.get('/customer/bookings/:id', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid booking ID.' });
    const list = mysqlStore
      ? await mysqlStore.listBookings({ customerId: req.user!.id })
      : demoStore.bookings.filter((b) => b.customerId === req.user!.id);
    const booking = list.find((b) => b.id === id);
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });
    res.json({ booking });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.get('/customer/inspections/:id', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid inspection report ID.' });
    const list = mysqlStore
      ? await mysqlStore.listInspections({ customerId: req.user!.id })
      : demoStore.inspections.filter((r) => r.customerId === req.user!.id);
    const report = list.find((r) => r.id === id);
    if (!report) return res.status(404).json({ error: 'Inspection report not found.' });
    res.json({ report });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.get('/customer/invoices/:id', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid invoice ID.' });
    const list = mysqlStore
      ? await mysqlStore.listInvoices(req.user!.id)
      : demoStore.invoices.filter((i) => i.customerId === req.user!.id);
    const invoice = list.find((i) => i.id === id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });
    res.json({ invoice });
  } catch (err) {
    fail(res, 400, err);
  }
});

const bookingCreateSchema = z.object({
  propertyId: z.coerce.number().int().positive(),
  serviceId: z.coerce.number().int().positive(),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  preferredSlot: z.string().trim().min(3).max(40),
  customerNotes: z.string().trim().max(600).default(''),
});

router.post('/customer/bookings', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const parsed = bookingCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please select a property, service, date, and time slot.' });
    const booking = mysqlStore
      ? await mysqlStore.createBooking(req.user!, parsed.data)
      : demoStore.createBooking(req.user!, parsed.data);
    res.status(201).json({ booking });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.post('/customer/bookings/:id/cancel', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid booking ID.' });
    const note = String(req.body?.note || 'Cancelled by customer').slice(0, 240);
    const updated = mysqlStore
      ? await mysqlStore.updateBookingStatus(req.user!, id, 'Cancelled', note)
      : demoStore.updateBookingStatus(req.user!, id, 'Cancelled', note);
    res.json({ booking: updated });
  } catch (err) {
    fail(res, 403, err);
  }
});

router.post('/customer/bookings/:id/review', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid booking ID.' });
    const parsed = z
      .object({ rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(500).default('') })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please pick a rating from 1 to 5.' });
    if (mysqlStore) {
      await mysqlStore.addReview(req.user!, id, parsed.data.rating, parsed.data.comment);
    } else {
      const b = demoStore.bookings.find((x) => x.id === id && x.customerId === req.user!.id && x.status === 'Completed');
      if (!b) return res.status(400).json({ error: 'Only completed bookings can be reviewed.' });
      b.review = { rating: parsed.data.rating, comment: parsed.data.comment, createdAt: new Date().toISOString() };
    }
    res.json({ ok: true });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.post('/customer/subscriptions', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        propertyId: z.coerce.number().int().positive(),
        planId: z.coerce.number().int().positive(),
        paymentMethod: z.enum(['upi_manual', 'cash']),
        paymentReference: z.string().trim().max(120).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid subscription details.' });
    const sub = mysqlStore
      ? await mysqlStore.createSubscription(req.user!, parsed.data as { propertyId: number; planId: number; paymentMethod: PaymentMethod; paymentReference: string })
      : demoStore.createSubscription(req.user!, parsed.data as { propertyId: number; planId: number; paymentMethod: PaymentMethod; paymentReference: string });
    res.status(201).json({ subscription: sub });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.post('/customer/invoices/:id/pay', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid invoice ID.' });
    const parsed = z
      .object({
        method: z.enum(['upi_manual', 'cash']),
        utrOrReference: z.string().trim().min(3).max(120),
        notes: z.string().trim().max(240).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please provide your UPI UTR or cash handover note.' });
    const invoice = mysqlStore
      ? await mysqlStore.submitPayment(req.user!, id, parsed.data.method, parsed.data.utrOrReference, parsed.data.notes)
      : demoStore.submitPayment(req.user!, id, parsed.data.method, parsed.data.utrOrReference, parsed.data.notes);
    res.json({ invoice });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.post('/customer/complaints', requireRole('customer'), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        bookingId: z.coerce.number().int().positive().nullable().optional(),
        subject: z.string().trim().min(3).max(160),
        description: z.string().trim().min(5).max(1000),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please describe your issue.' });
    const complaint = mysqlStore
      ? await mysqlStore.createComplaint(req.user!, { bookingId: parsed.data.bookingId || null, subject: parsed.data.subject, description: parsed.data.description })
      : demoStore.createComplaint(req.user!, { bookingId: parsed.data.bookingId || null, subject: parsed.data.subject, description: parsed.data.description });
    res.status(201).json({ complaint });
  } catch (err) {
    fail(res, 400, err);
  }
});

// ---------- Partner Routes ----------
router.get('/partner/overview', requireRole('partner'), async (req: AuthRequest, res) => {
  const uid = req.user!.id;
  const [jobs, commissions, inspections, notifications] = mysqlStore
    ? await Promise.all([
        mysqlStore.listBookings({ partnerId: uid }),
        mysqlStore.listCommissions(uid),
        mysqlStore.listInspections({ inspectorId: uid }),
        mysqlStore.listNotifications(uid),
      ])
    : [
        demoStore.bookings.filter((b) => b.assignedPartnerId === uid),
        demoStore.commissions.filter((c) => c.partnerId === uid),
        demoStore.inspections.filter((r) => r.inspectorId === uid),
        demoStore.notifications.filter((n) => n.userId === uid),
      ];
  res.json({ profile: req.user, jobs, commissions, inspections, notifications });
});

router.post('/partner/jobs/:id/accept', requireRole('partner'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid job ID.' });
    if (req.user!.partnerProfile?.approvalStatus !== 'approved') {
      return res.status(403).json({ error: 'Your partner account must be approved by Admin before accepting jobs.' });
    }
    const updated = mysqlStore
      ? await mysqlStore.updateBookingStatus(req.user!, id, 'Accepted', 'Accepted by assigned service partner')
      : demoStore.updateBookingStatus(req.user!, id, 'Accepted', 'Accepted by assigned service partner');
    res.json({ job: updated });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.post('/partner/jobs/:id/reject', requireRole('partner'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid job ID.' });
    const reason = String(req.body?.reason || 'Schedule conflict').slice(0, 200);
    const updated = mysqlStore
      ? await mysqlStore.rejectPartnerJob(req.user!, id, reason)
      : demoStore.rejectPartnerJob(req.user!, id, reason);
    res.json({ job: updated });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.post('/partner/jobs/:id/status', requireRole('partner'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid job ID.' });
    const parsed = z
      .object({
        status: z.enum(['In Progress', 'Completed']),
        note: z.string().trim().max(300).default(''),
        completionNotes: z.string().trim().max(1000).optional(),
        beforePhotoUrl: z.string().trim().max(255).nullable().optional(),
        afterPhotoUrl: z.string().trim().max(255).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status update.' });
    const updated = mysqlStore
      ? await mysqlStore.updateBookingStatus(req.user!, id, parsed.data.status, parsed.data.note, {
          completionNotes: parsed.data.completionNotes,
          beforePhotoUrl: parsed.data.beforePhotoUrl,
          afterPhotoUrl: parsed.data.afterPhotoUrl,
        })
      : demoStore.updateBookingStatus(req.user!, id, parsed.data.status, parsed.data.note, {
          completionNotes: parsed.data.completionNotes,
          beforePhotoUrl: parsed.data.beforePhotoUrl,
          afterPhotoUrl: parsed.data.afterPhotoUrl,
        });
    res.json({ job: updated });
  } catch (err) {
    fail(res, 400, err);
  }
});

const inspectionSchema = z.object({
  bookingId: z.coerce.number().int().positive().nullable().optional(),
  propertyId: z.coerce.number().int().positive(),
  inspectionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  overallCondition: z.enum(['Excellent', 'Good', 'Needs Attention', 'Urgent Repair']),
  doorsWindowsStatus: z.string().trim().min(2).max(255),
  electricalIssues: z.string().trim().min(2).max(255),
  plumbingIssues: z.string().trim().min(2).max(255),
  waterLeakageStatus: z.string().trim().min(2).max(255),
  cleanlinessStatus: z.string().trim().min(2).max(255),
  generalObservations: z.string().trim().min(2).max(1200),
  inspectorNotes: z.string().trim().max(1000).default(''),
  photos: z
    .array(z.object({ photoUrl: z.string().trim().min(1).max(255), caption: z.string().trim().max(160).default('') }))
    .max(6)
    .default([]),
});

router.post('/inspections', requireRole('partner', 'admin'), async (req: AuthRequest, res) => {
  try {
    if (req.user!.role === 'partner' && req.user!.partnerProfile?.approvalStatus !== 'approved') {
      return res.status(403).json({ error: 'Only approved partners can submit inspection reports.' });
    }
    const parsed = inspectionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Incomplete inspection form.' });
    const payload = { ...parsed.data, bookingId: parsed.data.bookingId || null };
    const report = mysqlStore
      ? await mysqlStore.createInspectionReport(req.user!, payload as { bookingId: number | null; propertyId: number; inspectionDate: string; overallCondition: InspectionCondition; doorsWindowsStatus: string; electricalIssues: string; plumbingIssues: string; waterLeakageStatus: string; cleanlinessStatus: string; generalObservations: string; inspectorNotes: string; photos: { photoUrl: string; caption: string }[] })
      : demoStore.createInspectionReport(req.user!, payload as { bookingId: number | null; propertyId: number; inspectionDate: string; overallCondition: InspectionCondition; doorsWindowsStatus: string; electricalIssues: string; plumbingIssues: string; waterLeakageStatus: string; cleanlinessStatus: string; generalObservations: string; inspectorNotes: string; photos: { photoUrl: string; caption: string }[] });
    res.status(201).json({ report });
  } catch (err) {
    fail(res, 400, err);
  }
});

// ---------- Administrator Routes (Strictly Enforced Server-Side) ----------
router.get('/admin/overview', requireRole('admin'), async (_req: AuthRequest, res) => {
  if (mysqlStore) {
    const [stats, customers, partners, properties, bookings, services, plans, subscriptions, inspections, invoices, commissions, complaints, logs] =
      await Promise.all([
        mysqlStore.getOverviewStats(),
        mysqlStore.listUsersByRole('customer'),
        mysqlStore.listUsersByRole('partner'),
        mysqlStore.listProperties(),
        mysqlStore.listBookings({}),
        mysqlStore.listServices(true),
        mysqlStore.listPlans(),
        mysqlStore.listSubscriptions(),
        mysqlStore.listInspections({}),
        mysqlStore.listInvoices(),
        mysqlStore.listCommissions(),
        mysqlStore.listComplaints(),
        mysqlStore.listLogs(),
      ]);
    return res.json({ stats, customers, partners, properties, bookings, services, plans, subscriptions, inspections, invoices, commissions, complaints, logs });
  }

  return res.json({
    stats: demoStore.getOverviewStats(),
    customers: demoStore.listUsersByRole('customer'),
    partners: demoStore.listUsersByRole('partner'),
    properties: demoStore.properties,
    bookings: demoStore.bookings,
    services: demoStore.services,
    plans: demoStore.plans,
    subscriptions: demoStore.subscriptions,
    inspections: demoStore.inspections,
    invoices: demoStore.invoices,
    commissions: demoStore.commissions,
    complaints: demoStore.complaints,
    logs: demoStore.logs,
  });
});

router.post('/admin/partners/:id/approval', requireRole('admin'), async (req: AuthRequest, res) => {
  const id = asId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid partner ID.' });
  const parsed = z
    .object({
      status: z.enum(['pending', 'approved', 'rejected', 'suspended']),
      commissionRate: z.coerce.number().min(0).max(50).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid approval update.' });
  const updated = mysqlStore
    ? await mysqlStore.updatePartnerApproval(req.user!, id, parsed.data.status as PartnerApprovalStatus, parsed.data.commissionRate)
    : demoStore.updatePartnerApproval(req.user!, id, parsed.data.status as PartnerApprovalStatus, parsed.data.commissionRate);
  if (!updated) return res.status(404).json({ error: 'Partner not found.' });
  res.json({ partner: updated });
});

router.post('/admin/bookings/:id/assign', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid booking ID.' });
    const partnerId = Number(req.body?.partnerId);
    if (!Number.isInteger(partnerId) || partnerId <= 0) return res.status(400).json({ error: 'Select a valid partner.' });
    const note = String(req.body?.note || '').slice(0, 240);
    const updated = mysqlStore
      ? await mysqlStore.assignPartner(req.user!, id, partnerId, note || undefined)
      : demoStore.assignPartner(req.user!, id, partnerId, note || undefined);
    res.json({ booking: updated });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.post('/admin/bookings/:id/status', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid booking ID.' });
    const status = String(req.body?.status || '') as BookingStatus;
    if (!BOOKING_STATUS_FLOW.includes(status)) return res.status(400).json({ error: 'Invalid booking status.' });
    const note = String(req.body?.note || '').slice(0, 240);
    const updated = mysqlStore
      ? await mysqlStore.updateBookingStatus(req.user!, id, status, note || undefined)
      : demoStore.updateBookingStatus(req.user!, id, status, note || undefined);
    res.json({ booking: updated });
  } catch (err) {
    fail(res, 400, err);
  }
});

const serviceSchema = z.object({
  id: z.coerce.number().int().positive().nullable().optional(),
  slug: z.string().trim().min(2).max(120).optional(),
  name: z.string().trim().min(2).max(140),
  category: z.string().trim().min(2).max(80),
  summary: z.string().trim().min(5).max(260),
  description: z.string().trim().min(5).max(1500),
  basePrice: z.coerce.number().min(0).max(500000),
  priceUnit: z.string().trim().min(1).max(40),
  durationLabel: z.string().trim().min(1).max(40),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().default(10),
  imageUrl: z.string().trim().max(255).nullable().optional(),
});

router.post('/admin/services', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = serviceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid service details.' });
    const slug = parsed.data.slug || parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const serviceData = {
      slug,
      name: parsed.data.name,
      category: parsed.data.category,
      summary: parsed.data.summary,
      description: parsed.data.description,
      basePrice: parsed.data.basePrice,
      priceUnit: parsed.data.priceUnit,
      durationLabel: parsed.data.durationLabel,
      isActive: parsed.data.isActive,
      sortOrder: parsed.data.sortOrder,
      imageUrl: parsed.data.imageUrl || null,
    };
    const service = mysqlStore
      ? await mysqlStore.upsertService(req.user!, parsed.data.id || null, serviceData)
      : demoStore.upsertService(req.user!, parsed.data.id || null, serviceData);
    res.json({ service });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.delete('/admin/services/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid service ID.' });
    const disabled = mysqlStore
      ? await mysqlStore.disableService(req.user!, id)
      : demoStore.disableService(req.user!, id);
    if (!disabled) return res.status(404).json({ error: 'Service not found.' });
    res.json({ ok: true });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.put('/admin/plans/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid plan ID.' });
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(120).optional(),
        tagline: z.string().trim().min(4).max(220).optional(),
        priceMin: z.coerce.number().min(0).optional(),
        priceMax: z.coerce.number().min(0).optional(),
        defaultMonthlyPrice: z.coerce.number().min(0).optional(),
        isActive: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid plan update.' });
    const plan = mysqlStore
      ? await mysqlStore.updatePlan(req.user!, id, parsed.data)
      : demoStore.updatePlan(req.user!, id, parsed.data);
    res.json({ plan });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.put('/admin/subscriptions/:id/status', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid subscription ID.' });
    const status = String(req.body?.status || '') as SubscriptionStatus;
    if (!['Pending Payment', 'Active', 'Paused', 'Cancelled'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status.' });
    }
    const sub = mysqlStore
      ? await mysqlStore.updateSubscriptionStatus(req.user!, id, status)
      : demoStore.updateSubscriptionStatus(req.user!, id, status);
    res.json({ subscription: sub });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.post('/admin/invoices/:invoiceId/payments/:paymentId/verify', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const invoiceId = asId(req.params.invoiceId);
    const paymentId = asId(req.params.paymentId);
    if (!invoiceId || !paymentId) return res.status(400).json({ error: 'Invalid invoice or payment ID.' });
    const approve = Boolean(req.body?.approve);
    const notes = String(req.body?.notes || '').slice(0, 240);
    const invoice = mysqlStore
      ? await mysqlStore.verifyPayment(req.user!, invoiceId, paymentId, approve, notes)
      : demoStore.verifyPayment(req.user!, invoiceId, paymentId, approve, notes);
    res.json({ invoice });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.post('/admin/commissions/:id/mark-paid', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid commission ID.' });
    const commission = mysqlStore
      ? await mysqlStore.markCommissionPaid(req.user!, id)
      : demoStore.markCommissionPaid(req.user!, id);
    res.json({ commission });
  } catch (err) {
    fail(res, 400, err);
  }
});

router.put('/admin/complaints/:id', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = asId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid complaint ID.' });
    const parsed = z
      .object({
        status: z.enum(['Open', 'In Review', 'Resolved', 'Closed']),
        adminResponse: z.string().trim().max(1000).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid complaint update.' });
    const complaint = mysqlStore
      ? await mysqlStore.resolveComplaint(req.user!, id, parsed.data.status as ComplaintStatus, parsed.data.adminResponse)
      : demoStore.resolveComplaint(req.user!, id, parsed.data.status as ComplaintStatus, parsed.data.adminResponse);
    res.json({ complaint });
  } catch (err) {
    fail(res, 400, err);
  }
});

export default router;
