import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import type { SafeUser, UserRole } from '../../src/shared/types.ts';
import { ADMIN_ENV, IS_PRODUCTION, SESSION_TTL_MS } from '../config.ts';
import { demoStore, getDataMode, mysqlStore } from '../db/index.ts';
import {
  type AuthRequest,
  authRateLimiter,
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
} from '../middleware/auth.ts';
import { canUserAccessUpload, parsePrivateUploadUrl } from '../middleware/upload.ts';
import { translateDatabaseError } from '../utils/errors.ts';

const router = Router();

// Precomputed dummy bcrypt hash so unknown-email logins take comparable CPU time.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 10);

const strongUserPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must include at least one letter.')
  .regex(/\d/, 'Password must include at least one number.');

const strongAdminPassword = z
  .string()
  .min(10, 'Admin password must be at least 10 characters.')
  .max(128)
  .regex(/[A-Z]/, 'Admin password must include an uppercase letter.')
  .regex(/[a-z]/, 'Admin password must include a lowercase letter.')
  .regex(/\d/, 'Admin password must include a number.');

const loginSchema = z.object({
  email: z.string().trim().email().max(190),
  password: z.string().min(6).max(128),
  expectedRole: z.enum(['customer', 'partner', 'city_admin', 'admin']).optional(),
});

const registerCustomerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(190),
  phone: z.string().trim().min(8).max(24),
  password: strongUserPassword,
  city: z.string().trim().max(80).optional(),
  isNriOrOutstation: z.boolean().optional(),
});

const registerPartnerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(190),
  phone: z.string().trim().min(8).max(24),
  password: strongUserPassword,
  primarySkill: z.string().trim().min(2).max(120),
  experienceYears: z.coerce.number().int().min(0).max(60),
  serviceArea: z.string().trim().min(2).max(220),
  cityId: z.coerce.number().int().positive().nullable().optional(),
  serviceAreaIds: z.array(z.coerce.number().int().positive()).max(30).optional(),
  serviceIds: z.array(z.coerce.number().int().positive()).max(30).optional(),
  idProofType: z.enum(['Aadhaar', 'PAN', 'Voter ID', 'Driving Licence']),
  idProofLast4: z.string().trim().min(4).max(8),
  bio: z.string().trim().max(500).default(''),
  profilePhotoUrl: z.string().trim().max(255).nullable().optional(),
  bankAccountName: z.string().trim().max(120).optional(),
  bankAccountLast4: z.string().trim().max(8).optional(),
  ifscCode: z.string().trim().max(20).optional(),
  upiId: z.string().trim().max(120).optional(),
  workingHours: z.string().trim().max(60).optional(),
});

const setupAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(190),
  phone: z.string().trim().min(8).max(24),
  password: strongAdminPassword,
  setupToken: z.string().trim().max(256).optional(),
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(8).max(24).optional(),
  addressLine: z.string().trim().max(255).optional(),
  city: z.string().trim().max(80).optional(),
  pincode: z.string().trim().max(12).optional(),
  alternatePhone: z.string().trim().max(24).optional(),
  isNriOrOutstation: z.boolean().optional(),
  emergencyContact: z.string().trim().max(120).optional(),
  primarySkill: z.string().trim().max(120).optional(),
  experienceYears: z.coerce.number().int().min(0).max(60).optional(),
  serviceArea: z.string().trim().max(160).optional(),
  bio: z.string().trim().max(500).optional(),
  profilePhotoUrl: z.string().trim().max(255).nullable().optional(),
  bankAccountName: z.string().trim().max(120).optional(),
  bankAccountLast4: z.string().trim().max(8).optional(),
  ifscCode: z.string().trim().max(20).optional(),
  upiId: z.string().trim().max(120).optional(),
  workingHours: z.string().trim().max(60).optional(),
  availabilityStatus: z.enum(['available', 'busy', 'offline']).optional(),
  businessName: z.string().trim().max(140).optional(),
  idProofDocUrl: z.string().trim().max(255).nullable().optional(),
});

function handleError(res: Response, err: unknown) {
  const mapped = translateDatabaseError(err);
  return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
}

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function performLogin(req: AuthRequest, res: Response, forcedRole?: UserRole) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid email and password.' });
  }
  const requiredRole = forcedRole || parsed.data.expectedRole;
  const found = mysqlStore
    ? await mysqlStore.findUserByEmail(parsed.data.email)
    : await demoStore.findUserByEmail(parsed.data.email);

  const hashToCheck = found ? found.passwordHash : DUMMY_PASSWORD_HASH;
  const passwordValid = await bcrypt.compare(parsed.data.password, hashToCheck);

  if (!found || !found.isActive || !passwordValid) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  if (requiredRole) {
    const allowed =
      requiredRole === 'admin' && found.role === 'city_admin' ? true : found.role === requiredRole;
    if (!allowed) {
      const portalLabel =
        requiredRole === 'admin'
          ? 'Administrator'
          : requiredRole === 'city_admin'
            ? 'City Administrator'
            : requiredRole === 'partner'
              ? 'Service Provider'
              : 'Customer';
      return res.status(403).json({
        error: `This account is not authorized for the ${portalLabel} login portal.`,
      });
    }
  }

  const { passwordHash: _ignored, ...safeUser } = found;
  const sid = mysqlStore
    ? await mysqlStore.createSession(safeUser.id, SESSION_TTL_MS, req.ip, req.headers['user-agent'])
    : await demoStore.createSession(safeUser.id, SESSION_TTL_MS);

  setSessionCookie(req, res, sid);
  return res.json({ user: safeUser, dataMode: getDataMode() });
}

router.get('/status', async (req: AuthRequest, res) => {
  const mode = getDataMode();
  const hasAdmin = mysqlStore ? await mysqlStore.hasAdmin() : demoStore.hasAdmin();
  const envManagedAdmin = Boolean(ADMIN_ENV.email && ADMIN_ENV.password);
  // In production, web-based setup is only offered when ADMIN_SETUP_TOKEN is configured.
  const adminSetupRequired =
    !hasAdmin && !envManagedAdmin && (!IS_PRODUCTION || Boolean(ADMIN_ENV.setupToken));
  const adminSetupTokenRequired = Boolean(ADMIN_ENV.setupToken);

  res.json({
    dataMode: mode,
    adminSetupRequired,
    adminSetupTokenRequired,
    user: req.user || null,
    ...(mode === 'demo'
      ? {
          demoHints: {
            customerEmail: 'ananya.baruah@example.in',
            partnerEmail: 'bikash.partner@example.in',
            cityAdminEmail: 'guwahati.admin@example.in',
            note: 'Preview uses multi-city Assam sample data until MySQL env vars are configured.',
          },
        }
      : {}),
  });
});

router.get('/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.user, dataMode: getDataMode() });
});

// Explicitly block any public administrator registration attempts.
router.post(['/admin/register', '/register-admin'], (_req, res) => {
  return res.status(403).json({
    error: 'Public administrator registration is disabled. Use the one-time setup command or protected setup procedure.',
  });
});

// Protected one-time initial administrator setup:
// 1. Permanently locked once any admin account exists or ADMIN_EMAIL + ADMIN_PASSWORD are configured.
// 2. If ADMIN_SETUP_TOKEN is configured, caller must supply a matching token (constant-time check).
// 3. In production (NODE_ENV=production), web setup fails closed unless ADMIN_SETUP_TOKEN is set;
//    operators can always run `npm run admin:setup` directly on the server.
router.post('/setup-admin', authRateLimiter, async (req: AuthRequest, res) => {
  try {
    if (ADMIN_ENV.email && ADMIN_ENV.password) {
      return res.status(403).json({ error: 'Administrator account is already managed via environment variables.' });
    }
    const hasAdmin = mysqlStore ? await mysqlStore.hasAdmin() : demoStore.hasAdmin();
    if (hasAdmin) {
      return res.status(403).json({ error: 'Administrator setup is locked. An admin account already exists.' });
    }
    if (IS_PRODUCTION && !ADMIN_ENV.setupToken) {
      return res.status(403).json({
        error: 'Web-based admin setup is disabled in production without ADMIN_SETUP_TOKEN. Run `npm run admin:setup` on the server.',
      });
    }
    const parsed = setupAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid administrator setup details.' });
    }
    if (ADMIN_ENV.setupToken) {
      if (!parsed.data.setupToken || !timingSafeMatch(parsed.data.setupToken, ADMIN_ENV.setupToken)) {
        return res.status(403).json({ error: 'Invalid one-time admin setup token.' });
      }
    }

    const admin = mysqlStore
      ? await mysqlStore.createAdmin(parsed.data.fullName, parsed.data.email, parsed.data.phone, parsed.data.password)
      : await demoStore.createAdmin(parsed.data.fullName, parsed.data.email, parsed.data.phone, parsed.data.password);

    const sid = mysqlStore
      ? await mysqlStore.createSession(admin.id, SESSION_TTL_MS, req.ip, req.headers['user-agent'])
      : await demoStore.createSession(admin.id, SESSION_TTL_MS);

    setSessionCookie(req, res, sid);
    return res.status(201).json({ user: admin, dataMode: getDataMode() });
  } catch (err) {
    return handleError(res, err);
  }
});

// Unified login (supports optional expectedRole)
router.post('/login', authRateLimiter, async (req: AuthRequest, res) => {
  try {
    return await performLogin(req, res);
  } catch (err) {
    return handleError(res, err);
  }
});

// Role-specific login endpoints
router.post('/customer/login', authRateLimiter, async (req: AuthRequest, res) => {
  try {
    return await performLogin(req, res, 'customer');
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/partner/login', authRateLimiter, async (req: AuthRequest, res) => {
  try {
    return await performLogin(req, res, 'partner');
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/admin/login', authRateLimiter, async (req: AuthRequest, res) => {
  try {
    return await performLogin(req, res, 'admin');
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/city-admin/login', authRateLimiter, async (req: AuthRequest, res) => {
  try {
    return await performLogin(req, res, 'city_admin');
  } catch (err) {
    return handleError(res, err);
  }
});

// Customer registration (always assigns role='customer')
router.post('/register', authRateLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = registerCustomerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all fields.' });
    }
    const user = mysqlStore
      ? await mysqlStore.registerCustomer(parsed.data)
      : await demoStore.registerCustomer(parsed.data);

    const sid = mysqlStore
      ? await mysqlStore.createSession(user.id, SESSION_TTL_MS, req.ip, req.headers['user-agent'])
      : await demoStore.createSession(user.id, SESSION_TTL_MS);

    setSessionCookie(req, res, sid);
    return res.status(201).json({ user, dataMode: getDataMode() });
  } catch (err) {
    return handleError(res, err);
  }
});

// Partner registration (always assigns role='partner' and approvalStatus='pending')
router.post('/partner-register', authRateLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = registerPartnerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all partner details.' });
    }
    if (parsePrivateUploadUrl(parsed.data.profilePhotoUrl).isUploadPath) {
      return res.status(403).json({ error: 'Private upload URLs cannot be attached during unauthenticated registration.' });
    }
    const user = mysqlStore
      ? await mysqlStore.registerPartner(parsed.data)
      : await demoStore.registerPartner(parsed.data);

    const sid = mysqlStore
      ? await mysqlStore.createSession(user.id, SESSION_TTL_MS, req.ip, req.headers['user-agent'])
      : await demoStore.createSession(user.id, SESSION_TTL_MS);

    setSessionCookie(req, res, sid);
    return res.status(201).json({ user, dataMode: getDataMode() });
  } catch (err) {
    return handleError(res, err);
  }
});

router.post('/logout', async (req: AuthRequest, res) => {
  if (req.sessionId) {
    if (mysqlStore) await mysqlStore.deleteSession(req.sessionId);
    else await demoStore.deleteSession(req.sessionId);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

function checkStoreUploadAccess(actor: SafeUser, uploadUrl: string) {
  return mysqlStore ? mysqlStore.checkUploadAccess(actor, uploadUrl) : demoStore.checkUploadAccess(actor, uploadUrl);
}

function checkStoreUploadOwner(uploadUrl: string) {
  return mysqlStore ? mysqlStore.getUploadOwner(uploadUrl) : demoStore.getUploadOwner(uploadUrl);
}

router.put('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile details.' });
    }
    const allowedPhoto = await canUserAccessUpload(
      req.user!,
      parsed.data.profilePhotoUrl,
      checkStoreUploadAccess,
      checkStoreUploadOwner
    );
    if (!allowedPhoto) {
      return res.status(403).json({ error: 'You do not have permission to attach this profile photo.' });
    }
    const allowedIdDoc = await canUserAccessUpload(
      req.user!,
      parsed.data.idProofDocUrl,
      checkStoreUploadAccess,
      checkStoreUploadOwner
    );
    if (!allowedIdDoc) {
      return res.status(403).json({ error: 'You do not have permission to attach this ID document.' });
    }
    const updated = mysqlStore
      ? await mysqlStore.updateProfile(req.user!, parsed.data)
      : demoStore.updateProfile(req.user!.id, parsed.data);
    if (!updated) return res.status(404).json({ error: 'User not found.' });
    return res.json({ user: updated });
  } catch (err) {
    return handleError(res, err);
  }
});

export default router;
