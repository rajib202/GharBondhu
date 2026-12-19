import crypto from 'crypto';
import multer from 'multer';
import path from 'path';
import { UPLOADS_DIR } from '../config.ts';

const ALLOWED_MIME_TYPES = new Map<string, string>([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME_TYPES.get(file.mimetype);
    if (!ext) {
      return cb(new Error('Only JPG, PNG, and WebP images are allowed.'), '');
    }
    const safeName = `${Date.now()}-${crypto.randomUUID()}${ext}`;
    cb(null, safeName);
  },
});

export const uploadImage = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max
    files: 6,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExt = new Set(['.jpg', '.jpeg', '.png', '.webp']);
    if (!ALLOWED_MIME_TYPES.has(file.mimetype) || (ext && !allowedExt.has(ext))) {
      return cb(new Error('Invalid image file type. Allowed: JPG, PNG, WebP (max 5 MB).'));
    }
    cb(null, true);
  },
});
