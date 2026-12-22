// Rewarded videos. The app asks Google to show a video; when it is really watched, GOOGLE calls this server
// (server-side verification) and we record the perk. The app can never claim a reward on its own.
import { Router } from 'express';
import type { Pool, PoolClient } from 'pg';
import { pool } from './db.js';
import { HttpError } from './errors.js';
import { recordEvent, withUserLock } from './subscriptions.js';
import { REWARD_KINDS, TREND_PASS_MS, rewardFromParams, trendPassEnd, verifyAdMobSsv } from './rewardsCore.js';
import type { Reward, SsvKey } from './rewardsCore.js';

type Q = Pick<Pool | PoolClient, 'query'>;

export { TREND_PASS_MS };
export const CREDIT_LIFE_DAYS = 30;
export const DAILY_REWARD_CAP = 6;
const KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';

export interface Rewards { cameraCredits: number; trendPassUntil: number | null }

export async function loadRewards(userId: string, q: Q = pool, now = Date.now()): Promise<Rewards> {
  const { rows } = await q.query(
    `select count(*) filter (where kind = 'camera_save' and used_at is null and granted_at > now() - make_interval(days => $2::int))::int as credits,
            (extract(epoch from max(granted_at) filter (where kind = 'trend_day')) * 1000)::float8 as last_pass
       from ad_rewards where user_id = $1`,
    [userId, CREDIT_LIFE_DAYS],
  );
  const lastPass = rows[0].last_pass === null ? null : Number(rows[0].last_pass);
  return { cameraCredits: rows[0].credits, trendPassUntil: trendPassEnd(lastPass, now) };
}

/** Uses up one earned camera save. Call only after the reading has really been saved. */
export async function consumeCameraCredit(userId: string, q: Q = pool): Promise<void> {
  await q.query(
    `update ad_rewards set used_at = now()
      where id = (select id from ad_rewards
                   where user_id = $1 and kind = 'camera_save' and used_at is null and granted_at > now() - make_interval(days => $2::int)
                   order by granted_at limit 1)`,
    [userId, CREDIT_LIFE_DAYS],
  );
}

export async function grantReward(r: Reward): Promise<'granted' | 'repeat' | 'capped'> {
  return withUserLock(r.userId, async (q) => {
    if (!(await recordEvent(q, 'admob', r.txId, r.userId))) return 'repeat';
    const today = await q.query("select count(*)::int as n from ad_rewards where user_id = $1 and granted_at > now() - interval '24 hours'", [r.userId]);
    if (today.rows[0].n >= DAILY_REWARD_CAP) return 'capped';
    await q.query('insert into ad_rewards (user_id, kind) values ($1, $2)', [r.userId, r.kind]);
    return 'granted';
  });
}

// ---- Google's public keys, cached --------------------------------------------------------------

let cache: { at: number; keys: SsvKey[] } | null = null;

export async function loadKeys(fetchImpl: typeof fetch = fetch, force = false): Promise<SsvKey[]> {
  if (cache && !force && Date.now() - cache.at < 12 * 3_600_000) return cache.keys;
  try {
    const res = await fetchImpl(KEYS_URL);
    const json: any = await res.json();
    const keys: SsvKey[] = (json?.keys ?? []).map((k: any) => ({ keyId: String(k.keyId), pem: String(k.pem) }));
    if (!res.ok || !keys.length) throw new Error('no keys');
    cache = { at: Date.now(), keys };
    return keys;
  } catch (e) {
    if (cache) return cache.keys; // better a slightly old key list than none
    throw e;
  }
}

export const adsRouter = Router();

// Google calls this after a rewarded video. No login: the signature is the proof.
adsRouter.get('/ssv', async (req, res) => {
  const raw = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?') + 1) : '';
  let verdict = verifyAdMobSsv(raw, await loadKeys().catch(() => { throw new HttpError(503, 'Reward check is unavailable'); }));
  if (!verdict.ok && verdict.reason === 'unknown key') {
    verdict = verifyAdMobSsv(raw, await loadKeys(fetch, true).catch(() => []));
  }
  if (!verdict.ok) throw new HttpError(401, 'Bad signature');
  const reward = rewardFromParams(verdict.params);
  if (!reward) return res.json({ ok: true, ignored: 'not one of our rewards' });
  const exists = await pool.query('select 1 from users where id = $1', [reward.userId]);
  if (!exists.rowCount) return res.json({ ok: true, ignored: 'unknown account' });
  res.json({ ok: true, result: await grantReward(reward) });
});
