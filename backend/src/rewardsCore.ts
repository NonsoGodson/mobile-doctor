// Pure reward logic (no database), so it can be tested on its own.
import crypto from 'node:crypto';

export type RewardKind = 'camera_save' | 'trend_day';
export const REWARD_KINDS: readonly RewardKind[] = ['camera_save', 'trend_day'];
export const TREND_PASS_MS = 24 * 3_600_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SsvKey { keyId: string; pem: string }

/**
 * Checks Google's signature. The signed text is the query string up to "&signature=", exactly as sent,
 * so it must come from the raw URL and never from a parsed and re-encoded copy.
 */
export function verifyAdMobSsv(rawQuery: string, keys: SsvKey[]): { ok: true; params: Record<string, string> } | { ok: false; reason: string } {
  const at = rawQuery.indexOf('&signature=');
  if (at < 0) return { ok: false, reason: 'no signature' };
  const message = rawQuery.slice(0, at);
  const tail = new URLSearchParams(rawQuery.slice(at + 1));
  const signature = tail.get('signature');
  const keyId = tail.get('key_id');
  if (!signature || !keyId) return { ok: false, reason: 'no key id' };
  const key = keys.find((k) => k.keyId === keyId);
  if (!key) return { ok: false, reason: 'unknown key' };
  try {
    const good = crypto.verify('sha256', Buffer.from(message), crypto.createPublicKey(key.pem), Buffer.from(signature, 'base64url'));
    if (!good) return { ok: false, reason: 'bad signature' };
  } catch {
    return { ok: false, reason: 'bad signature' };
  }
  return { ok: true, params: Object.fromEntries(new URLSearchParams(rawQuery)) };
}

export interface Reward { userId: string; kind: RewardKind; txId: string }

/** What a verified callback is for. `user_id` is our account id and `custom_data` the kind, both set by the app. */
export function rewardFromParams(p: Record<string, string>, now = Date.now()): Reward | null {
  const kind = REWARD_KINDS.find((k) => k === p.custom_data);
  if (!kind || !p.user_id || !UUID.test(p.user_id) || !p.transaction_id) return null;
  const ts = Number(p.timestamp);
  if (Number.isFinite(ts) && Math.abs(now - ts) > 2 * 86_400_000) return null; // stale
  return { userId: p.user_id.toLowerCase(), kind, txId: p.transaction_id };
}

/** The end of a 24 hour trend pass given the time of the latest grant, or null if it has run out. */
export const trendPassEnd = (lastGrantMs: number | null, now = Date.now()): number | null =>
  lastGrantMs !== null && lastGrantMs + TREND_PASS_MS > now ? lastGrantMs + TREND_PASS_MS : null;

