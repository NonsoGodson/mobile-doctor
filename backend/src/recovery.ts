import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from './db.js';
import { createCode, consumeCode } from './codes.js';
import { sendCodeEmail } from './mailer.js';
import { HttpError } from './errors.js';
import { requireAuth, type AuthedRequest } from './middleware.js';

const email = z.string().trim().toLowerCase().email().max(254);
const code = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code');

export async function sendVerification(userId: string, to: string) {
  await sendCodeEmail(to, 'verify', await createCode(userId, 'verify'));
}

export const recoveryRouter = Router();

recoveryRouter.post('/verify-email', requireAuth, async (req, res) => {
  const body = z.object({ code }).parse(req.body);
  const id = (req as AuthedRequest).userId;
  await consumeCode(id, 'verify', body.code);
  await pool.query('update users set email_verified_at = now() where id = $1 and email_verified_at is null', [id]);
  res.json({ emailVerified: true });
});

recoveryRouter.post('/resend-verification', requireAuth, async (req, res) => {
  const id = (req as AuthedRequest).userId;
  const { rows } = await pool.query('select email, email_verified_at from users where id = $1', [id]);
  if (!rows[0]) throw new HttpError(404, 'Account not found');
  if (!rows[0].email_verified_at) await sendVerification(id, rows[0].email);
  res.status(204).end();
});

// Always answers the same way, so nobody can use it to find out which emails have accounts.
recoveryRouter.post('/forgot-password', async (req, res) => {
  const body = z.object({ email }).parse(req.body);
  const { rows } = await pool.query('select id from users where email = $1', [body.email]);
  if (rows[0]) {
    try {
      await sendCodeEmail(body.email, 'reset', await createCode(rows[0].id, 'reset'));
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e); // swallow cooldown errors on purpose
    }
  }
  res.json({ message: 'If an account exists for that email, we sent a 6-digit code.' });
});

recoveryRouter.post('/reset-password', async (req, res) => {
  const body = z
    .object({ email, code, newPassword: z.string().min(10, 'Use at least 10 characters').max(128) })
    .parse(req.body);
  const { rows } = await pool.query('select id from users where email = $1', [body.email]);
  if (!rows[0]) throw new HttpError(400, 'That code is not correct');
  const id = rows[0].id;

  await consumeCode(id, 'reset', body.code);
  const hash = await bcrypt.hash(body.newPassword, 12);
  await pool.query(
    'update users set password_hash = $1, email_verified_at = coalesce(email_verified_at, now()) where id = $2',
    [hash, id],
  );
  // Sign out every device. Existing access tokens stop working within 15 minutes.
  await pool.query('update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [id]);
  res.status(204).end();
});
