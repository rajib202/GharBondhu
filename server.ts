import 'dotenv/config';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { IS_PRODUCTION, PORT } from './server/config.ts';
import { initDatabase } from './server/db/index.ts';
import { attachSession, verifyMutationOrigin } from './server/middleware/auth.ts';
import apiRoutes from './server/routes/api.ts';
import authRoutes from './server/routes/auth.ts';
import { AppError, translateDatabaseError } from './server/utils/errors.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap() {
  await initDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers compatible with cross-origin preview frames
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use(attachSession);

  // API Routes with Origin / CSRF guard on cookie-authenticated mutations
  app.use('/api', verifyMutationOrigin);
  app.use('/api/auth', authRoutes);
  app.use('/api', apiRoutes);

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Upload, validation, database & fallback error handler
  app.use((err: Error & { code?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.code === 'LIMIT_FILE_SIZE' || err.message?.includes('File too large')) {
      return res.status(413).json({ error: 'Image exceeds 5 MB limit.' });
    }
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    if (err.message?.includes('image')) {
      return res.status(400).json({ error: err.message });
    }
    if (err.code && /^ER_|^ECONN|^ETIMEDOUT|^PROTOCOL_/.test(err.code)) {
      const mapped = translateDatabaseError(err);
      return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
    console.error('[GharBondhu Error]', err.message);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
      plugins: [
        {
          name: 'disable-dev-hmr-ws',
          transform(code, id) {
            if (id.includes('/vite/dist/client/client.mjs')) {
              return code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled in preview middleware mode */'
                )
                .replace(
                  'send(payload) {\n\t\tthis.transport.send(payload).catch((err) => {',
                  'send(_payload) {\n\t\treturn;\n\t\tPromise.resolve().catch((err) => {'
                );
            }
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname);
    // Support both running dist/server.js and tsx server.ts in production
    const staticDir = path.basename(distPath) === 'dist' ? distPath : path.resolve(process.cwd(), 'dist');
    app.use(express.static(staticDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[GharBondhu] Server listening on http://0.0.0.0:${PORT} (${IS_PRODUCTION ? 'production' : 'development'})`);
  });
}

bootstrap().catch((err) => {
  console.error('[GharBondhu] Fatal startup error:', err);
  process.exit(1);
});
