import { Router } from 'express';
import { z } from 'zod';
import { pool } from './db.js';
import { encryptJson, decryptJson } from './crypto.js';
import { HttpError } from './errors.js';
import { requireAuth, type AuthedRequest } from './middleware.js';
import { DEFAULT_RANGES, RANGE_KEYS, RANGE_LIMITS, normalizeRanges, type Ranges } from './rules.js';

export const DEFAULT_EMERGENCY_NUMBER = '112';

interface Stored {
  ranges?: Partial<Ranges>;
  emergencyNumber?: string;
}

export async function loadSettings(userId: string) {
  const { rows } = await pool.query('select data_enc from user_settings where user_id = $1', [userId]);
  const stored: Stored = rows[0] ? decryptJson<Stored>(rows[0].data_enc, `settings:${userId}`) : {};
  const overrides = stored.ranges ?? {};
  return {
    overrides,
    ranges: normalizeRanges(overrides), // clamped to safe limits even if limits change later
    emergencyNumber: stored.emergencyNumber ?? DEFAULT_EMERGENCY_NUMBER,
  };
}

const rangeShape = Object.fromEntries(RANGE_KEYS.map((k) => [k, z.number().finite().optional()]));
const putSchema = z.object({
  ranges: z.object(rangeShape).strict().default({}),
  emergencyNumber: z.string().trim().regex(/^\+?\d{3,15}$/, 'Enter digits only, for example 112').optional(),
});

export const settingsRouter = Router();
settingsRouter.use(requireAuth);

const view = (s: Awaited<ReturnType<typeof loadSettings>>) => ({
  ranges: s.ranges,
  overrides: s.overrides,
  defaults: DEFAULT_RANGES,
  limits: RANGE_LIMITS,
  emergencyNumber: s.emergencyNumber,
});

settingsRouter.get('/', async (req, res) => {
  res.json(view(await loadSettings((req as AuthedRequest).userId)));
});

// Replaces the user's overrides. Send ranges: {} to go back to the defaults.
settingsRouter.put('/', async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const body = putSchema.parse(req.body);
  const ranges: Partial<Ranges> = {};
  for (const k of RANGE_KEYS) {
    const v = body.ranges[k as keyof typeof body.ranges] as number | undefined;
    if (v === undefined) continue;
    const lim = RANGE_LIMITS[k];
    if (v < lim.min || v > lim.max) {
      throw new HttpError(400, `${lim.label} must be between ${lim.min} and ${lim.max} ${lim.unit}`);
    }
    if (v !== DEFAULT_RANGES[k]) ranges[k] = v; // only keep real changes
  }
  const stored: Stored = { ranges, emergencyNumber: body.emergencyNumber ?? DEFAULT_EMERGENCY_NUMBER };
  await pool.query(
    `insert into user_settings (user_id, data_enc) values ($1, $2)
     on conflict (user_id) do update set data_enc = excluded.data_enc, updated_at = now()`,
    [userId, encryptJson(stored, `settings:${userId}`)],
  );
  res.json(view(await loadSettings(userId)));
});
