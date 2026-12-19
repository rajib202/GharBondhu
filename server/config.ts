import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const PORT = Number(process.env.PORT) || 3000;
export const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Never hardcode session secrets; require SESSION_SECRET in production.
const rawSessionSecret = (process.env.SESSION_SECRET || '').trim();
export const HAS_SESSION_SECRET_ENV = rawSessionSecret.length >= 16;
export const SESSION_SECRET = rawSessionSecret || crypto.randomBytes(32).toString('hex');
export const SESSION_COOKIE_NAME = 'gharsathi_sid';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

// Supports MYSQL_* (canonical) with optional DB_* aliases for Hostinger convenience
export const MYSQL_CONFIG = {
  host: (process.env.MYSQL_HOST || process.env.DB_HOST || '').trim(),
  port: Number(process.env.MYSQL_PORT || process.env.DB_PORT) || 3306,
  user: (process.env.MYSQL_USER || process.env.DB_USER || '').trim(),
  password: process.env.MYSQL_PASSWORD ?? process.env.DB_PASSWORD ?? '',
  database: (process.env.MYSQL_DATABASE || process.env.DB_NAME || '').trim(),
  ssl: String(process.env.MYSQL_SSL || '').toLowerCase() === 'true',
};

export const HAS_MYSQL_ENV = Boolean(
  MYSQL_CONFIG.host && MYSQL_CONFIG.database && MYSQL_CONFIG.user
);

export const BCRYPT_ROUNDS = 12;

export const ADMIN_ENV = {
  email: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  password: process.env.ADMIN_PASSWORD || '',
  name: (process.env.ADMIN_NAME || 'GharSathi Administrator').trim(),
  setupToken: (process.env.ADMIN_SETUP_TOKEN || '').trim(),
};

export const BUSINESS_CONFIG = {
  whatsappNumber: (process.env.VITE_WHATSAPP_NUMBER || '919435000000').replace(/\D/g, ''),
  upiId: (process.env.UPI_ID || 'gharsathi@upi').trim(),
  upiMerchantName: (process.env.UPI_MERCHANT_NAME || 'GharSathi Property Care').trim(),
};

export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export function safeUploadPath(filename: string): string | null {
  const baseName = path.basename(filename);
  if (!baseName || baseName !== filename) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(baseName)) return null;
  const resolved = path.resolve(UPLOADS_DIR, baseName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;
  return resolved;
}

export function getMissingProductionEnvVars(): string[] {
  const missing: string[] = [];
  if (!MYSQL_CONFIG.host) missing.push('MYSQL_HOST');
  if (!MYSQL_CONFIG.database) missing.push('MYSQL_DATABASE');
  if (!MYSQL_CONFIG.user) missing.push('MYSQL_USER');
  if (!MYSQL_CONFIG.password) missing.push('MYSQL_PASSWORD');
  if (!HAS_SESSION_SECRET_ENV) missing.push('SESSION_SECRET (min 16 characters)');
  return missing;
}

export function formatDateISO(date: Date = new Date()): string {
  return date.toISOString();
}

export function formatDateOnly(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}
