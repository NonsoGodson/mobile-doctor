// Who is paying, until when, and what each plan allows. Pure: the database and payment providers live elsewhere.
import crypto from 'node:crypto';

export type Source = 'revenuecat' | 'paystack' | 'manual';
export type SubStatus = 'active' | 'canceled' | 'grace' | 'expired';

/** One provider's view of a person's subscription. A person can have one per provider; access is the latest end. */
export interface SubState {
  source: Source;
  status: SubStatus;
  periodEnd: number | null; // ms since epoch: access lasts until then
  lastEventMs: number; // newest provider event applied, so old or repeated events change nothing
  store: string | null;
  productId: string | null;
  externalRef: string | null; // for Paystack: the subscription code, needed to manage or cancel it
}

export const emptyState = (source: Source): SubState => ({
  source, status: 'expired', periodEnd: null, lastEventMs: 0, store: null, productId: null, externalRef: null,
});

export const isPremium = (s: Pick<SubState, 'periodEnd'>, now = Date.now()) => s.periodEnd !== null && s.periodEnd > now;

/** The state that grants the longest access, across providers. */
export function bestState(states: SubState[]): SubState | null {
  return states.reduce<SubState | null>((best, s) => (!best || (s.periodEnd ?? 0) > (best.periodEnd ?? 0) ? s : best), null);
}

// ---- what free and premium get --------------------------------------------------------------

/**
 * NEVER behind the paywall: urgent alerts and the emergency button, entering and viewing readings, data export,
 * account deletion, password recovery. Safety information and a person's rights are not for sale.
 */
export const FREE_LIMITS = { trendDaysMax: 7, cameraSavesPer30Days: 3, medicationsMax: 2 } as const;

export interface Gate { feature: string; message: string }

export const gateTrend = (premium: boolean, days: number): Gate | null =>
  premium || days <= FREE_LIMITS.trendDaysMax
    ? null
    : { feature: 'long_trends', message: `Charts longer than ${FREE_LIMITS.trendDaysMax} days are part of Premium.` };

export const gateImport = (premium: boolean): Gate | null =>
  premium ? null : { feature: 'health_sync', message: 'Syncing Apple Health or Health Connect is part of Premium.' };

/** `extraSaves` are camera saves earned by watching a rewarded video. */
export function gateReading(premium: boolean, r: { type: string; source: string }, cameraSavesLast30: number, extraSaves = 0): Gate | null {
  if (premium) return null;
  if (r.type === 'hrv') return { feature: 'hrv', message: 'Heart rate variability is part of Premium.' };
  if (r.source === 'camera' && r.type === 'heart_rate' && cameraSavesLast30 >= FREE_LIMITS.cameraSavesPer30Days + extraSaves) {
    return {
      feature: 'camera_saves',
      message: `Free accounts can save ${FREE_LIMITS.cameraSavesPer30Days} camera heart checks every 30 days. Premium saves them all.`,
    };
  }
  return null;
}

// ---- RevenueCat (App Store and Google Play subscriptions) -----------------------------------

export interface RcEvent {
  id?: string;
  type: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  event_timestamp_ms?: number;
  expiration_at_ms?: number | null;
  grace_period_expiration_at_ms?: number | null;
  product_id?: string;
  store?: string;
  environment?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The app signs in to RevenueCat with our user id, so a real purchase carries a UUID. Anonymous ids are ignored. */
export function rcUserId(e: RcEvent): string | null {
  return [e.app_user_id, e.original_app_user_id, ...(e.aliases ?? [])].find((id): id is string => !!id && UUID.test(id)) ?? null;
}

const GRANTS = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'PRODUCT_CHANGE', 'SUBSCRIPTION_EXTENDED', 'TEMPORARY_ENTITLEMENT_GRANT', 'NON_RENEWING_PURCHASE']);

export interface Applied { state: SubState; applied: boolean; reason?: string }

export function applyRevenueCatEvent(state: SubState, e: RcEvent, opts: { allowSandbox: boolean }): Applied {
  const skip = (reason: string): Applied => ({ state, applied: false, reason });
  if (e.type === 'TEST') return skip('test event');
  // Sandbox purchases cost nothing, so they must never unlock a live account.
  if (e.environment === 'SANDBOX' && !opts.allowSandbox) return skip('sandbox purchase ignored');
  const ts = e.event_timestamp_ms;
  if (typeof ts !== 'number') return skip('no timestamp');
  if (ts < state.lastEventMs) return skip('older than what we already have');

  const exp = e.expiration_at_ms ?? null;
  let status: SubStatus;
  let end: number | null;
  if (GRANTS.has(e.type)) {
    if (exp === null) return skip('no expiry date');
    status = 'active';
    end = exp;
  } else if (e.type === 'CANCELLATION' || e.type === 'SUBSCRIPTION_PAUSED') {
    status = 'canceled'; // turned off renewal: access continues until the end of what was paid for
    end = exp ?? state.periodEnd;
  } else if (e.type === 'BILLING_ISSUE') {
    status = 'grace'; // payment failed; the store may retry. Keep access to the end of the grace period.
    end = e.grace_period_expiration_at_ms ?? exp ?? state.periodEnd;
  } else if (e.type === 'EXPIRATION') {
    status = 'expired';
    end = exp ?? Math.min(state.periodEnd ?? ts, ts);
  } else {
    return skip(`${e.type} needs no action`);
  }
  return {
    applied: true,
    state: { ...state, source: 'revenuecat', status, periodEnd: end, lastEventMs: ts, store: e.store ?? state.store, productId: e.product_id ?? state.productId },
  };
}

// ---- Paystack (web payments) ----------------------------------------------------------------

export type Interval = 'monthly' | 'yearly';
export const PAYSTACK_GRACE_MS = 3 * 86_400_000; // a failed card is retried; do not cut access the same minute

/** Calendar months and years, clamped so Jan 31 plus a month is Feb 28 and not March 3. */
export function addInterval(fromMs: number, interval: Interval): number {
  const d = new Date(fromMs);
  const months = interval === 'monthly' ? 1 : 12;
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime();
}

/** A successful charge. Renewing early extends from the old end, not from today, so nothing paid for is lost. */
export function applyPaystackCharge(state: SubState, c: { paidAtMs: number; interval: Interval }): SubState {
  const trueEnd = state.periodEnd === null ? 0 : state.periodEnd - PAYSTACK_GRACE_MS;
  return {
    ...state, source: 'paystack', status: 'active', store: 'paystack', lastEventMs: Math.max(state.lastEventMs, c.paidAtMs),
    periodEnd: addInterval(Math.max(c.paidAtMs, trueEnd), c.interval) + PAYSTACK_GRACE_MS,
  };
}

export function applyPaystackSubscription(state: SubState, s: { code?: string; nextPaymentMs?: number | null }): SubState {
  const next = s.nextPaymentMs ? s.nextPaymentMs + PAYSTACK_GRACE_MS : null;
  return {
    ...state, source: 'paystack', store: 'paystack', externalRef: s.code ?? state.externalRef,
    periodEnd: next && (state.periodEnd === null || next > state.periodEnd) ? next : state.periodEnd,
  };
}

/** Cancelled or switched to not renew: still active until the end of what was paid for. */
export const applyPaystackCancel = (state: SubState): SubState => ({ ...state, source: 'paystack', status: 'canceled' });

export const applyPaystackPaymentFailed = (state: SubState): SubState =>
  state.status === 'canceled' || state.status === 'expired' ? state : { ...state, source: 'paystack', status: 'grace' };

export function verifyPaystackSignature(raw: Buffer | string, signature: string | undefined, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac('sha512', secret).update(raw).digest();
  let given: Buffer;
  try {
    given = Buffer.from(signature, 'hex');
  } catch {
    return false;
  }
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

/** Constant-time comparison of two secrets of any length. */
export function safeEqual(a: string, b: string): boolean {
  const h = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}

export interface PaystackFacts {
  event: string;
  status?: string;
  reference?: string;
  paidAtMs?: number;
  email?: string;
  userId?: string;
  planKey?: string;
  planCode?: string;
  subscriptionCode?: string;
  nextPaymentMs?: number;
}

const ms = (v: unknown) => {
  const t = typeof v === 'string' || typeof v === 'number' ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? t : undefined;
};
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/** Pulls the few fields we need out of a Paystack event or a verified transaction, tolerating missing parts. */
export function paystackFacts(body: any): PaystackFacts {
  const data = body?.data ?? {};
  let meta = data.metadata;
  if (typeof meta === 'string') {
    try { meta = JSON.parse(meta); } catch { meta = {}; }
  }
  const plan = typeof data.plan === 'object' && data.plan ? data.plan : data.subscription?.plan;
  return {
    event: String(body?.event ?? 'charge.success'),
    status: str(data.status),
    reference: str(data.reference),
    paidAtMs: ms(data.paid_at ?? data.paidAt),
    email: str(data.customer?.email ?? data.subscription?.customer?.email)?.toLowerCase(),
    userId: str(meta?.userId),
    planKey: str(meta?.planKey),
    planCode: str(plan?.plan_code ?? (typeof data.plan === 'string' ? data.plan : undefined)),
    subscriptionCode: str(data.subscription_code ?? data.subscription?.subscription_code),
    nextPaymentMs: ms(data.next_payment_date ?? data.subscription?.next_payment_date),
  };
}

export function intervalFor(f: Pick<PaystackFacts, 'planKey' | 'planCode'>, plans: { monthly: string; yearly: string }): Interval | null {
  if (f.planKey === 'monthly' || f.planKey === 'yearly') return f.planKey;
  if (f.planCode && f.planCode === plans.monthly) return 'monthly';
  if (f.planCode && f.planCode === plans.yearly) return 'yearly';
  return null; // a one-off payment, or a plan that is not ours
}
