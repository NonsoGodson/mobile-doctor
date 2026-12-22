import crypto from 'node:crypto';
import { pool } from './db.js';
import { config } from './config.js';
import { HttpError } from './errors.js';

export type Purpose = 'verify' | 'reset';

const TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;

const digest = (userId: string, purpose: Purpose, code: string) =>
  crypto.createHmac('sha256', config.jwtSecret).update(`${userId}:${purpose}:${code}`).digest();

/** Creates a fresh code and invalidates earlier ones. Throws 429 if one was issued under a minute ago. */
export async function createCode(userId: string, purpose: Purpose): Promise<string> {
  const recent = await pool.query(
    `select 1 from email_codes
      where user_id = $1 and purpose = $2 and created_at > now() - make_interval(secs => $3::int)`,
    [userId, purpose, RESEND_COOLDOWN_SECONDS],
  );
  if (recent.rowCount) throw new HttpError(429, 'Please wait a minute before asking for another code');

  await pool.query(
    'update email_codes set consumed_at = now() where user_id = $1 and purpose = $2 and consumed_at is null',
    [userId, purpose],
  );
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await pool.query(
    `insert into email_codes (user_id, purpose, code_hash, expires_at)
     values ($1, $2, $3, now() + make_interval(mins => $4::int))`,
    [userId, purpose, digest(userId, purpose, code).toString('hex'), TTL_MINUTES],
  );
  return code;
}

/** Checks a code and marks it used. Five wrong guesses lock the code. */
export async function consumeCode(userId: string, purpose: Purpose, code: string): Promise<void> {
  const { rows } = await pool.query(
    `select id, code_hash, attempts from email_codes
      where user_id = $1 and purpose = $2 and consumed_at is null and expires_at > now()
      order by created_at desc limit 1`,
    [userId, purpose],
  );
  const row = rows[0];
  if (!row) throw new HttpError(400, 'That code has expired. Ask for a new one');
  if (row.attempts >= MAX_ATTEMPTS) throw new HttpError(400, 'Too many wrong attempts. Ask for a new code');

  const ok = crypto.timingSafeEqual(Buffer.from(row.code_hash, 'hex'), digest(userId, purpose, code));
  if (!ok) {
    await pool.query('update email_codes set attempts = attempts + 1 where id = $1', [row.id]);
    throw new HttpError(400, 'That code is not correct');
  }
  await pool.query('update email_codes set consumed_at = now() where id = $1', [row.id]);
}
