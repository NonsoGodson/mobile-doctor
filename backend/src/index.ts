import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { config } from './config.js';
import { authRouter, meRouter } from './auth.js';
import { recoveryRouter } from './recovery.js';
import { vitalsRouter } from './vitals.js';
import { settingsRouter } from './settings.js';
import { billingRouter } from './billingRoutes.js';
import { adsRouter } from './rewards.js';
import { HttpError } from './errors.js';
import { webGuard } from './webauth.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // behind a reverse proxy / PaaS; needed for correct rate-limit IPs
app.use((helmet as any)());
// Native apps send no Origin header; this only governs the web/PWA build.
app.use(cors({ origin: config.corsOrigins.length ? config.corsOrigins : false, credentials: true }));
// The raw bytes are kept because Paystack signs the exact body it sends, so we must check that, not a re-encoded copy.
app.use(express.json({ limit: '100kb', verify: (req, _res, buf) => { (req as any).rawBody = buf; } }));

app.get('/health', (_req, res) => res.json({ ok: true }));
// Code endpoints send email and can be guessed against, so they get a tighter limit.
app.use(
  ['/auth/forgot-password', '/auth/reset-password', '/auth/verify-email', '/auth/resend-verification'],
  (rateLimit as any)({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }),
);
app.use(
  '/auth',
  webGuard(config.corsOrigins),
  (rateLimit as any)({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }),
  authRouter,
  recoveryRouter,
);
app.use('/me', meRouter);
app.use('/settings', settingsRouter);
app.use('/billing', billingRouter);
app.use('/ads', adsRouter);
app.use(
  '/vitals',
  (rateLimit as any)({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }),
  vitalsRouter,
);

app.use((_req, _res, next) => next(new HttpError(404, 'Not found')));

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid input' });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side' });
});

app.listen(config.port, () => console.log(`Mobile Doctor API on :${config.port}`));
