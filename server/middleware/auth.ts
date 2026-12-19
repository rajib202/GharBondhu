import type { CookieOptions, NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import type { SafeUser, UserRole } from '../../src/shared/types.ts';
import { SESSION_COOKIE_NAME, SESSION_TTL_MS } from '../config.ts';
import { demoStore, mysqlStore } from '../db/index.ts';

export interface AuthRequest extends Request {
  user?: SafeUser;
  sessionId?: string;
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
});

const SESSION_ID_PATTERN = /^[a-f0-9]{64}$/;

function buildCookieConfig(req: Request): {
  isCrossSite: boolean;
  options: CookieOptions & { partitioned?: boolean };
} {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const configuredSameSite = (process.env.COOKIE_SAME_SITE || '').toLowerCase();
  const forceSecure = String(process.env.COOKIE_SECURE || '').toLowerCase() === 'true';
  const useCrossSiteCookie = configuredSameSite === 'none' || isHttps;
  const secure = useCrossSiteCookie || forceSecure;

  const options: CookieOptions & { partitioned?: boolean } = {
    httpOnly: true,
    secure,
    sameSite: useCrossSiteCookie ? 'none' : 'lax',
    path: '/',
  };
  if (useCrossSiteCookie) {
    options.partitioned = true;
  }
  return { isCrossSite: useCrossSiteCookie, options };
}

export function setSessionCookie(req: Request, res: Response, sessionId: string) {
  const { options } = buildCookieConfig(req);
  res.cookie(SESSION_COOKIE_NAME, sessionId, {
    ...options,
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSessionCookie(req: Request, res: Response) {
  const { options } = buildCookieConfig(req);
  res.clearCookie(SESSION_COOKIE_NAME, options);
}

// CSRF guard for cookie-authenticated mutations
export function verifyMutationOrigin(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'GharSathi') {
    return next();
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        return next();
      }
    } catch {
      return res.status(403).json({ error: 'Invalid request origin.' });
    }
  }
  if (!origin) {
    return next();
  }
  return res.status(403).json({ error: 'Cross-origin request blocked.' });
}

export async function attachSession(req: AuthRequest, _res: Response, next: NextFunction) {
  const sid = req.cookies?.[SESSION_COOKIE_NAME];
  if (!sid || typeof sid !== 'string' || !SESSION_ID_PATTERN.test(sid)) {
    return next();
  }
  const user = mysqlStore
    ? await mysqlStore.getSessionUser(sid)
    : await demoStore.getSessionUser(sid);
  if (user) {
    req.user = user;
    req.sessionId = sid;
  }
  next();
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to access this resource.' });
    }
    next();
  };
}
