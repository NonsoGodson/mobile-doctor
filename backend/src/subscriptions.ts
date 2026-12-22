import type { Pool, PoolClient } from 'pg';
import { pool } from './db.js';
import { bestState, isPremium, type Source, type SubState, type SubStatus } from './billing.js';

type Q = Pick<Pool | PoolClient, 'query'>;

const toState = (r: any): SubState => ({
  source: r.source as Source,
  status: r.status as SubStatus,
  periodEnd: r.period_end ? new Date(r.period_end).getTime() : null,
  lastEventMs: Number(r.last_event_ms),
  store: r.store,
  productId: r.product_id,
  externalRef: r.external_ref,
});

export async function loadStates(userId: string, q: Q = pool): Promise<SubState[]> {
  const { rows } = await q.query(
    'select source, status, period_end, store, product_id, external_ref, last_event_ms from subscriptions where user_id = $1',
    [userId],
  );
  return rows.map(toState);
}

export async function saveState(q: Q, userId: string, s: SubState) {
  await q.query(
    `insert into subscriptions (user_id, source, status, period_end, store, product_id, external_ref, last_event_ms)
     values ($1, $2, $3, to_timestamp($4::double precision / 1000.0), $5, $6, $7, $8)
     on conflict (user_id, source) do update set
       status = excluded.status, period_end = excluded.period_end, store = excluded.store, product_id = excluded.product_id,
       external_ref = coalesce(excluded.external_ref, subscriptions.external_ref),
       last_event_ms = excluded.last_event_ms, updated_at = now()`,
    [userId, s.source, s.status, s.periodEnd, s.store, s.productId, s.externalRef, s.lastEventMs],
  );
}

/** True the first time an event key is seen, false for a repeat. */
export async function recordEvent(q: Q, provider: string, key: string, userId: string): Promise<boolean> {
  const r = await q.query(
    'insert into billing_events (provider, event_key, user_id) values ($1, $2, $3) on conflict do nothing returning 1',
    [provider, key, userId],
  );
  return (r.rowCount ?? 0) > 0;
}

/** Serialises changes for one person, so two webhooks arriving together cannot overwrite each other. */
export async function withUserLock<T>(userId: string, fn: (q: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('select pg_advisory_xact_lock(hashtext($1))', [userId]);
    const out = await fn(client);
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

export interface Entitlement {
  premium: boolean;
  status: 'free' | SubStatus;
  until: number | null;
  source: Source | null;
  store: string | null;
}

export async function loadEntitlement(userId: string, now = Date.now()): Promise<Entitlement> {
  const best = bestState(await loadStates(userId));
  if (!best) return { premium: false, status: 'free', until: null, source: null, store: null };
  const premium = isPremium(best, now);
  return { premium, status: premium ? best.status : 'expired', until: best.periodEnd, source: best.source, store: best.store };
}
