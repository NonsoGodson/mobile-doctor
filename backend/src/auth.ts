import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from './db.js';
import { config } from './config.js';
import { HttpError } from './errors.js';
import { requireAuth, type AuthedRequest } from './middleware.js';
import { sendVerification } from './recovery.js';
import { vitalToApi } from './vitals.js';
import { REFRESH_COOKIE, cookieOptions, isWebClient, parseCookies } from './webauth.js';
import { decideRefresh } from './refresh.js';
import { loadSettings } from './settings.js';

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

const publicUser = (r: any) => ({ id: r.id, email: r.email, emailVerified: !!r.email_verified_at });

const email = z.string().trim().toLowerCase().email().max(254);

const registerSchema = z.object({
  email,
  password: z.string().min(10, 'Use at least 10 characters').max(128),
  consents: z.object({
    terms: z.literal(true),
    privacy: z.literal(true),
    healthData: z.literal(true),
  }),
  consentVersion: z.string().max(20).default('1.0'),
});
const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
const tokenSchema = z.object({ refreshToken: z.string().min(20).max(200) });

async function issueTokens(userId: string) {
  const accessToken = jwt.sign({}, config.jwtSecret, {
    subject: userId,
    expiresIn: config.accessTtlSeconds,
  });
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  await pool.query(
    `insert into refresh_tokens (user_id, token_hash, expires_at)
     values ($1, $2, now() + make_interval(days => $3::int))`,
    [userId, sha256(refreshToken), config.refreshTtlDays],
  );
  return { accessToken, refreshToken };
}

const refreshCookie = () =>
  cookieOptions({ secure: config.cookieSecure, sameSite: config.cookieSameSite, path: config.cookiePath, days: config.refreshTtlDays });
const clearRefreshCookie = (res: Response) => res.clearCookie(REFRESH_COOKIE, { ...refreshCookie(), maxAge: undefined });

/** Browsers get the refresh token as an httpOnly cookie. Native apps get it in the body. */
function sendSession(req: Request, res: Response, status: number, user: object, tokens: { accessToken: string; refreshToken: string }) {
  if (isWebClient(req)) {
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, refreshCookie());
    res.status(status).json({ user, accessToken: tokens.accessToken });
  } else {
    res.status(status).json({ user, ...tokens });
  }
}

function readRefreshToken(req: Request): string | undefined {
  if (isWebClient(req)) return parseCookies(req.headers.cookie)[REFRESH_COOKIE];
  return tokenSchema.safeParse(req.body).data?.refreshToken;
}

export const authRouter = Router();

authRouter.post('/register', async (req, res) => {
  const body = registerSchema.parse(req.body);
  const passwordHash = await bcrypt.hash(body.password, 12);

  const client = await pool.connect();
  let user: any;
  try {
    await client.query('begin');
    const result = await client.query(
      'insert into users (email, password_hash) values ($1, $2) returning id, email, email_verified_at',
      [body.email, passwordHash],
    );
    user = result.rows[0];
    for (const type of ['terms', 'privacy', 'health_data']) {
      await client.query('insert into consents (user_id, type, version) values ($1, $2, $3)', [
        user.id,
        type,
        body.consentVersion,
      ]);
    }
    await client.query('commit');
  } catch (e: any) {
    await client.query('rollback');
    if (e.code === '23505') throw new HttpError(409, 'An account with this email already exists');
    throw e;
  } finally {
    client.release();
  }

  sendVerification(user.id, user.email).catch((e) => console.error('verification email failed', e));
  sendSession(req, res, 201, publicUser(user), await issueTokens(user.id));
});

authRouter.post('/login', async (req, res) => {
  const body = loginSchema.parse(req.body);
  const { rows } = await pool.query('select id, email, email_verified_at, password_hash from users where email = $1', [
    body.email,
  ]);
  const user = rows[0];
  const ok = await bcrypt.compare(body.password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Email or password is incorrect');
  sendSession(req, res, 200, publicUser(user), await issueTokens(user.id));
});

// Refresh tokens rotate on every use. Presenting an already-used token signals theft,
// so all of that user's sessions are revoked.
authRouter.post('/refresh', async (req, res) => {
  const fail = () => {
    if (isWebClient(req)) clearRefreshCookie(res); // stop the browser sending a dead token
    throw new HttpError(401, 'Please sign in again');
  };
  const refreshToken = readRefreshToken(req);
  if (!refreshToken) return fail();

  const { rows } = await pool.query(
    `select rt.id, rt.user_id, rt.revoked_at, rt.expires_at, u.email, u.email_verified_at
       from refresh_tokens rt join users u on u.id = rt.user_id
      where rt.token_hash = $1`,
    [sha256(refreshToken)],
  );
  const row = rows[0];
  const decision = decideRefresh(row);
  if (decision === 'unknown' || decision === 'expired') return fail();
  if (decision === 'reuse') {
    // A spent token came back long after it was used: treat it as stolen and end every session.
    await pool.query('update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [row.user_id]);
    return fail();
  }
  if (decision === 'ok') await pool.query('update refresh_tokens set revoked_at = now() where id = $1', [row.id]);
  sendSession(req, res, 200, publicUser({ id: row.user_id, ...row }), await issueTokens(row.user_id));
});

authRouter.post('/logout', async (req, res) => {
  const refreshToken = readRefreshToken(req);
  if (refreshToken) {
    await pool.query('update refresh_tokens set revoked_at = now() where token_hash = $1 and revoked_at is null', [
      sha256(refreshToken),
    ]);
  }
  if (isWebClient(req)) clearRefreshCookie(res);
  res.status(204).end();
});

export const meRouter = Router();
meRouter.use(requireAuth);

meRouter.get('/', async (req, res) => {
  const { rows } = await pool.query('select id, email, email_verified_at, created_at from users where id = $1', [
    (req as AuthedRequest).userId,
  ]);
  if (!rows[0]) throw new HttpError(404, 'Account not found');
  res.json({ user: publicUser(rows[0]) });
});

// Right of access / portability (GDPR, NDPR): everything we hold about the user.
meRouter.get('/export', async (req, res) => {
  const id = (req as AuthedRequest).userId;
  const [user, consents, vitals, settings] = await Promise.all([
    pool.query('select id, email, email_verified_at, created_at from users where id = $1', [id]),
    pool.query('select type, version, accepted_at from consents where user_id = $1 order by accepted_at', [id]),
    pool.query(
      'select id, user_id, type, unit, source, measured_at, data_enc from vitals where user_id = $1 order by measured_at',
      [id],
    ),
    loadSettings(id).then((x) => ({ ranges: x.overrides, emergencyNumber: x.emergencyNumber })),
  ]);
  res.json({
    exportedAt: new Date().toISOString(),
    user: user.rows[0],
    consents: consents.rows,
    vitals: vitals.rows.map((r) => vitalToApi(r)),
    settings,
  });
});

// Right to erasure: permanently deletes the account and all linked data (cascade).
meRouter.delete('/', async (req, res) => {
  const { password } = z.object({ password: z.string().min(1).max(128) }).parse(req.body);
  const id = (req as AuthedRequest).userId;
  const { rows } = await pool.query('select password_hash from users where id = $1', [id]);
  if (!rows[0] || !(await bcrypt.compare(password, rows[0].password_hash))) {
    throw new HttpError(403, 'Password is incorrect');
  }
  await pool.query('delete from users where id = $1', [id]);
  if (isWebClient(req)) clearRefreshCookie(res);
  res.status(204).end();
});
