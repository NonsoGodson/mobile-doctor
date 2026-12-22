import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from './db.js';
import { requireAuth, type AuthedRequest } from './middleware.js';
import { encryptJson, decryptJson } from './crypto.js';
import { HttpError } from './errors.js';
import { ABOUT, assess, refLines, type Ranges } from './rules.js';
import { loadSettings } from './settings.js';
import { checkSource, type Source } from './sources.js';
import { gateImport, gateReading, gateTrend } from './billing.js';
import { loadEntitlement } from './subscriptions.js';
import { FREE_LIMITS } from './billing.js';
import { consumeCameraCredit, loadRewards } from './rewards.js';
import { ReadingError, TYPES, normalizeReading, type NormalizedReading } from './readings.js';

const createSchema = z.object({
  type: z.enum(TYPES),
  value: z.number().finite(),
  value2: z.number().finite().optional(),
  unit: z.string().max(10),
  measuredAt: z.string().datetime({ offset: true }).optional(),
  context: z.string().max(20).optional(),
  note: z.string().trim().max(300).optional(),
  source: z.enum(['manual', 'camera']).default('manual'),
  quality: z.enum(['good', 'fair']).optional(),
  clientId: z.string().uuid().optional(), // lets the app retry a send safely
});

interface Payload { value: number; value2?: number; context?: string; note?: string; quality?: string }

export function vitalToApi(row: any, ranges?: Ranges) {
  const d = decryptJson<Payload>(row.data_enc, `${row.id}:${row.user_id}`);
  return {
    id: row.id as string,
    type: row.type as string,
    unit: row.unit as string,
    source: row.source as string,
    measuredAt: new Date(row.measured_at).toISOString(),
    value: d.value,
    value2: d.value2 ?? null,
    context: d.context ?? null,
    note: d.note ?? null,
    quality: d.quality ?? null,
    assessment: ranges ? assess(row.type, d.value, d.value2 ?? null, d.context ?? null, ranges) : undefined,
  };
}

const COLUMNS = 'id, user_id, type, unit, source, measured_at, data_enc';

/** Runs the shared checks and turns a rejection into a 400 the app can show. */
function normalizeOr400(input: Parameters<typeof normalizeReading>[0]): NormalizedReading {
  try {
    return normalizeReading(input);
  } catch (e) {
    if (e instanceof ReadingError) throw new HttpError(400, e.message);
    throw e;
  }
}

export const vitalsRouter = Router();
vitalsRouter.use(requireAuth);

vitalsRouter.post('/', async (req, res) => {
  const body = createSchema.parse(req.body);
  const userId = (req as unknown as AuthedRequest).userId;

  const n = normalizeOr400(body);
  const sourceError = checkSource(body.type, body.source, body.quality);
  if (sourceError) throw new HttpError(400, sourceError);

  // Free accounts have a few limits. They never apply to safety information (alerts, the emergency button) or to data export.
  const { premium } = await loadEntitlement(userId);
  let cameraSaves = 0;
  if (!premium && body.source === 'camera' && body.type === 'heart_rate') {
    const used = await pool.query(
      `select count(*)::int as n from vitals
        where user_id = $1 and source = 'camera' and type = 'heart_rate' and created_at > now() - interval '30 days'`,
      [userId],
    );
    cameraSaves = used.rows[0].n;
  }
  const extra = premium ? 0 : (await loadRewards(userId)).cameraCredits; // earned by watching a video
  const gate = gateReading(premium, { type: body.type, source: body.source }, cameraSaves, extra);
  if (gate) throw new HttpError(402, gate.message, 'premium_required');

  const rowId = crypto.randomUUID();
  const payload: Payload = { value: n.value, value2: n.value2, context: n.context, note: body.note || undefined, quality: body.quality };
  const externalId = body.clientId ? `client:${body.clientId}` : null;
  const { rows } = await pool.query(
    `insert into vitals (id, user_id, type, unit, source, measured_at, data_enc, external_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (user_id, external_id) where external_id is not null do nothing
     returning ${COLUMNS}`,
    [rowId, userId, n.type, n.canonical, body.source, n.measuredAt, encryptJson(payload, `${rowId}:${userId}`), externalId],
  );
  const { ranges } = await loadSettings(userId);
  if (!rows[0]) {
    // The same clientId was saved before: this is a retry (for example after a dropped connection). Return what we have.
    const existing = await pool.query(`select ${COLUMNS} from vitals where user_id = $1 and external_id = $2`, [userId, externalId]);
    return res.status(200).json({ item: vitalToApi(existing.rows[0], ranges), duplicate: true });
  }
  // A save beyond the free allowance was paid for with an earned credit: use it up.
  if (!premium && body.source === 'camera' && body.type === 'heart_rate' && cameraSaves >= FREE_LIMITS.cameraSavesPer30Days) await consumeCameraCredit(userId);
  res.status(201).json({ item: vitalToApi(rows[0], ranges) });
});

// ---- import from Apple Health / Health Connect ----------------------------

const importItem = z.object({
  type: z.enum(TYPES),
  value: z.number().finite(),
  value2: z.number().finite().optional(),
  unit: z.string().max(10),
  measuredAt: z.string().datetime({ offset: true }),
  context: z.string().max(20).optional(),
  externalId: z.string().min(1).max(120),
});
const importSchema = z.object({
  source: z.enum(['healthkit', 'health_connect']),
  items: z.array(z.unknown()).max(200),
});

async function upsertImported(userId: string, source: Source, externalId: string, n: NormalizedReading) {
  const payload: Payload = { value: n.value, value2: n.value2, context: n.context };
  for (let attempt = 0; attempt < 2; attempt++) {
    const existing = await pool.query('select id from vitals where user_id = $1 and external_id = $2', [userId, externalId]);
    if (existing.rows[0]) {
      const rowId = existing.rows[0].id as string; // keep the id: the ciphertext is bound to it
      await pool.query(
        `update vitals set type = $3, unit = $4, source = $5, measured_at = $6, data_enc = $7
          where id = $1 and user_id = $2`,
        [rowId, userId, n.type, n.canonical, source, n.measuredAt, encryptJson(payload, `${rowId}:${userId}`)],
      );
      return 'updated' as const;
    }
    const rowId = crypto.randomUUID();
    try {
      await pool.query(
        `insert into vitals (id, user_id, type, unit, source, measured_at, data_enc, external_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [rowId, userId, n.type, n.canonical, source, n.measuredAt, encryptJson(payload, `${rowId}:${userId}`), externalId],
      );
      return 'created' as const;
    } catch (e: any) {
      if (e.code !== '23505') throw e; // two syncs raced; loop once more and update instead
    }
  }
  throw new HttpError(409, 'Could not save an imported reading. Please try again');
}

// Bad items are skipped and counted; they never reject the whole batch.
vitalsRouter.post('/import', async (req, res) => {
  const body = importSchema.parse(req.body);
  const userId = (req as unknown as AuthedRequest).userId;
  const importGate = gateImport((await loadEntitlement(userId)).premium);
  if (importGate) throw new HttpError(402, importGate.message, 'premium_required');
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const problems: string[] = [];
  const skip = (why: string) => {
    skipped++;
    if (problems.length < 5) problems.push(why);
  };

  for (const raw of body.items) {
    const parsed = importItem.safeParse(raw);
    if (!parsed.success) { skip(parsed.error.issues[0]?.message ?? 'Invalid item'); continue; }
    const item = parsed.data;
    const sourceError = checkSource(item.type, body.source);
    if (sourceError) { skip(sourceError); continue; }
    let n: NormalizedReading;
    try {
      n = normalizeReading(item);
    } catch (e) {
      if (e instanceof ReadingError) { skip(e.message); continue; }
      throw e;
    }
    if ((await upsertImported(userId, body.source, item.externalId, n)) === 'created') created++;
    else updated++;
  }
  res.json({ created, updated, skipped, problems });
});

// "Delete what you imported": removes every reading that came from one health app.
vitalsRouter.delete('/source/:source', async (req, res) => {
  const source = z.enum(['healthkit', 'health_connect']).parse(req.params.source);
  const result = await pool.query('delete from vitals where user_id = $1 and source = $2', [
    (req as unknown as AuthedRequest).userId,
    source,
  ]);
  res.json({ deleted: result.rowCount ?? 0 });
});

const listSchema = z.object({
  type: z.enum(TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.string().datetime({ offset: true }).optional(),
});

vitalsRouter.get('/', async (req, res) => {
  const q = listSchema.parse(req.query);
  const { rows } = await pool.query(
    `select ${COLUMNS} from vitals
      where user_id = $1 and ($2::text is null or type = $2) and ($3::timestamptz is null or measured_at < $3)
      order by measured_at desc, id desc limit $4`,
    [(req as unknown as AuthedRequest).userId, q.type ?? null, q.before ?? null, q.limit],
  );
  const { ranges } = await loadSettings((req as unknown as AuthedRequest).userId);
  const items = rows.map((r) => vitalToApi(r, ranges));
  res.json({ items, nextBefore: items.length === q.limit ? items[items.length - 1].measuredAt : null });
});

// Newest reading of each type, for the home screen.
vitalsRouter.get('/latest', async (req, res) => {
  const { rows } = await pool.query(
    `select distinct on (type) ${COLUMNS} from vitals where user_id = $1 order by type, measured_at desc`,
    [(req as unknown as AuthedRequest).userId],
  );
  const { ranges } = await loadSettings((req as unknown as AuthedRequest).userId);
  res.json({ items: rows.map((r) => vitalToApi(r, ranges)) });
});

// Readings from the last 7 days that were outside the usual range, newest first.
vitalsRouter.get('/alerts', async (req, res) => {
  const userId = (req as unknown as AuthedRequest).userId;
  const { ranges } = await loadSettings(userId);
  const { rows } = await pool.query(
    `select ${COLUMNS} from vitals
      where user_id = $1 and measured_at >= now() - interval '7 days'
      order by measured_at desc limit 300`,
    [userId],
  );
  const items = rows
    .map((r) => vitalToApi(r, ranges))
    .filter((v) => v.assessment && ['watch', 'doctor', 'emergency'].includes(v.assessment.level))
    .slice(0, 20);
  res.json({ items });
});

const trendSchema = z.object({
  type: z.enum(TYPES),
  days: z.enum(['7', '30', '90']).default('30').transform(Number),
});

// Chart data for one type over 7, 30 or 90 days, plus summary numbers and reference lines.
vitalsRouter.get('/trend', async (req, res) => {
  const q = trendSchema.parse(req.query);
  const userId = (req as unknown as AuthedRequest).userId;
  const passActive = (await loadRewards(userId)).trendPassUntil !== null; // a rewarded video unlocks a day
  const trendGate = gateTrend((await loadEntitlement(userId)).premium || passActive, q.days);
  if (trendGate) throw new HttpError(402, trendGate.message, 'premium_required');
  const { ranges } = await loadSettings(userId);
  const { rows } = await pool.query(
    `select ${COLUMNS} from vitals
      where user_id = $1 and type = $2 and measured_at >= now() - make_interval(days => $3::int)
      order by measured_at asc limit 1000`,
    [userId, q.type, q.days],
  );
  const items = rows.map((r) => vitalToApi(r, ranges));
  const stats = (nums: number[]) =>
    nums.length
      ? { min: Math.min(...nums), max: Math.max(...nums), avg: nums.reduce((x, y) => x + y, 0) / nums.length }
      : { min: null, max: null, avg: null };
  const second = items.map((i) => i.value2).filter((n): n is number => n != null);
  res.json({
    type: q.type,
    days: q.days,
    points: items.map((i) => ({
      id: i.id, measuredAt: i.measuredAt, value: i.value, value2: i.value2,
      context: i.context, level: i.assessment?.level ?? null,
    })),
    summary: { count: items.length, ...stats(items.map((i) => i.value)), second: second.length ? stats(second) : null },
    refLines: refLines(q.type, ranges),
    about: ABOUT[q.type] ?? '',
    latest: items.length ? items[items.length - 1] : null,
  });
});

vitalsRouter.delete('/:id', async (req, res) => {
  const rowId = z.string().uuid().parse(req.params.id);
  const result = await pool.query('delete from vitals where id = $1 and user_id = $2', [
    rowId,
    (req as unknown as AuthedRequest).userId,
  ]);
  if (!result.rowCount) throw new HttpError(404, 'Reading not found');
  res.status(204).end();
});
