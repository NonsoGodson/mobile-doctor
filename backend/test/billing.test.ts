import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  FREE_LIMITS, addInterval, applyPaystackCancel, applyPaystackCharge, applyPaystackPaymentFailed, applyPaystackSubscription,
  applyRevenueCatEvent, bestState, emptyState, gateImport, gateReading, gateTrend, intervalFor, isPremium, paystackFacts,
  PAYSTACK_GRACE_MS, rcUserId, safeEqual, verifyPaystackSignature,
} from '../src/billing.ts';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 26, 12, 0, 0);
const UID = '0b7f6f3e-5c0e-4b53-9d0f-2f4f3f6a9a11';
const prod = { allowSandbox: false };
const rc = emptyState('revenuecat');

test('access lasts until the end date, and the latest end across providers wins', () => {
  assert.equal(isPremium({ periodEnd: NOW + 1 }, NOW), true);
  assert.equal(isPremium({ periodEnd: NOW }, NOW), false);
  assert.equal(isPremium({ periodEnd: null }, NOW), false);
  const a = { ...emptyState('revenuecat'), periodEnd: NOW + DAY };
  const b = { ...emptyState('paystack'), periodEnd: NOW + 5 * DAY };
  assert.equal(bestState([a, b])!.source, 'paystack');
  assert.equal(bestState([]), null);
});

test('free accounts: 7-day charts, 3 saved camera checks a month, no HRV, no health-app sync', () => {
  assert.equal(gateTrend(false, 7), null);
  assert.equal(gateTrend(false, 30)!.feature, 'long_trends');
  assert.equal(gateTrend(false, 90)!.feature, 'long_trends');
  assert.equal(gateTrend(true, 90), null);
  assert.equal(gateImport(false)!.feature, 'health_sync');
  assert.equal(gateImport(true), null);
  const cam = { type: 'heart_rate', source: 'camera' };
  assert.equal(gateReading(false, cam, FREE_LIMITS.cameraSavesPer30Days - 1), null);
  assert.equal(gateReading(false, cam, FREE_LIMITS.cameraSavesPer30Days)!.feature, 'camera_saves');
  assert.equal(gateReading(false, { type: 'hrv', source: 'camera' }, 0)!.feature, 'hrv');
  assert.equal(gateReading(true, { type: 'hrv', source: 'camera' }, 99), null);
});

test('safety and basics are never gated', () => {
  for (const type of ['bp', 'glucose', 'temperature', 'weight', 'height', 'spo2', 'steps', 'sleep']) {
    assert.equal(gateReading(false, { type, source: 'manual' }, 99), null, type);
  }
  assert.equal(gateReading(false, { type: 'heart_rate', source: 'manual' }, 99), null);
});

// ---- RevenueCat ----

const ev = (type: string, extra: Record<string, unknown> = {}) => ({
  id: `evt-${type}`, type, app_user_id: UID, event_timestamp_ms: NOW, environment: 'PRODUCTION', store: 'APP_STORE', product_id: 'premium_monthly', ...extra,
});

test('a purchase grants access until the store expiry date', () => {
  const r = applyRevenueCatEvent(rc, ev('INITIAL_PURCHASE', { expiration_at_ms: NOW + 30 * DAY }), prod);
  assert.equal(r.applied, true);
  assert.equal(r.state.status, 'active');
  assert.equal(isPremium(r.state, NOW + 29 * DAY), true);
  assert.equal(isPremium(r.state, NOW + 31 * DAY), false);
  assert.equal(r.state.store, 'APP_STORE');
});

test('a renewal extends access', () => {
  const first = applyRevenueCatEvent(rc, ev('INITIAL_PURCHASE', { expiration_at_ms: NOW + 30 * DAY }), prod).state;
  const renewed = applyRevenueCatEvent(first, ev('RENEWAL', { event_timestamp_ms: NOW + 30 * DAY, expiration_at_ms: NOW + 60 * DAY }), prod).state;
  assert.equal(renewed.periodEnd, NOW + 60 * DAY);
});

test('cancelling keeps access until the end of what was paid for; only expiry ends it', () => {
  const bought = applyRevenueCatEvent(rc, ev('INITIAL_PURCHASE', { expiration_at_ms: NOW + 30 * DAY }), prod).state;
  const cancelled = applyRevenueCatEvent(bought, ev('CANCELLATION', { event_timestamp_ms: NOW + DAY, expiration_at_ms: NOW + 30 * DAY }), prod).state;
  assert.equal(cancelled.status, 'canceled');
  assert.equal(isPremium(cancelled, NOW + 20 * DAY), true);
  const expired = applyRevenueCatEvent(cancelled, ev('EXPIRATION', { event_timestamp_ms: NOW + 30 * DAY, expiration_at_ms: NOW + 30 * DAY }), prod).state;
  assert.equal(expired.status, 'expired');
  assert.equal(isPremium(expired, NOW + 31 * DAY), false);
  const back = applyRevenueCatEvent(cancelled, ev('UNCANCELLATION', { event_timestamp_ms: NOW + 2 * DAY, expiration_at_ms: NOW + 30 * DAY }), prod).state;
  assert.equal(back.status, 'active');
});

test('a refund (cancellation with a past expiry) ends access at once', () => {
  const bought = applyRevenueCatEvent(rc, ev('INITIAL_PURCHASE', { expiration_at_ms: NOW + 30 * DAY }), prod).state;
  const refunded = applyRevenueCatEvent(bought, ev('CANCELLATION', { event_timestamp_ms: NOW + 1000, expiration_at_ms: NOW }), prod).state;
  assert.equal(isPremium(refunded, NOW + 1000), false);
});

test('a billing problem keeps access through the grace period, or stops at the expiry if there is none', () => {
  const bought = applyRevenueCatEvent(rc, ev('INITIAL_PURCHASE', { expiration_at_ms: NOW + DAY }), prod).state;
  const withGrace = applyRevenueCatEvent(bought, ev('BILLING_ISSUE', { event_timestamp_ms: NOW + DAY, expiration_at_ms: NOW + DAY, grace_period_expiration_at_ms: NOW + 4 * DAY }), prod).state;
  assert.equal(withGrace.status, 'grace');
  assert.equal(isPremium(withGrace, NOW + 3 * DAY), true);
  assert.equal(isPremium(withGrace, NOW + 5 * DAY), false);
  const noGrace = applyRevenueCatEvent(bought, ev('BILLING_ISSUE', { event_timestamp_ms: NOW + DAY, expiration_at_ms: NOW + DAY }), prod).state;
  assert.equal(isPremium(noGrace, NOW + 2 * DAY), false);
});

test('repeated and out-of-order events change nothing', () => {
  const e = ev('INITIAL_PURCHASE', { expiration_at_ms: NOW + 30 * DAY });
  const once = applyRevenueCatEvent(rc, e, prod).state;
  assert.deepEqual(applyRevenueCatEvent(once, e, prod).state, once); // same event twice
  const later = applyRevenueCatEvent(once, ev('CANCELLATION', { event_timestamp_ms: NOW + 5000, expiration_at_ms: NOW + 30 * DAY }), prod).state;
  const stale = applyRevenueCatEvent(later, ev('RENEWAL', { event_timestamp_ms: NOW + 1000, expiration_at_ms: NOW + 90 * DAY }), prod);
  assert.equal(stale.applied, false);
  assert.equal(stale.state.periodEnd, NOW + 30 * DAY);
});

test('sandbox purchases never unlock a live account', () => {
  const e = ev('INITIAL_PURCHASE', { environment: 'SANDBOX', expiration_at_ms: NOW + 30 * DAY });
  assert.equal(applyRevenueCatEvent(rc, e, prod).applied, false);
  assert.equal(applyRevenueCatEvent(rc, e, { allowSandbox: true }).applied, true);
});

test('test pings, missing data and irrelevant events are ignored safely', () => {
  assert.equal(applyRevenueCatEvent(rc, ev('TEST'), prod).applied, false);
  assert.equal(applyRevenueCatEvent(rc, { type: 'INITIAL_PURCHASE', expiration_at_ms: NOW }, prod).applied, false);
  assert.equal(applyRevenueCatEvent(rc, ev('INITIAL_PURCHASE', { expiration_at_ms: null }), prod).applied, false);
  assert.equal(applyRevenueCatEvent(rc, ev('TRANSFER'), prod).applied, false);
});

test('only our own user ids are trusted, not anonymous ones', () => {
  assert.equal(rcUserId({ type: 'X', app_user_id: UID }), UID);
  assert.equal(rcUserId({ type: 'X', app_user_id: '$RCAnonymousID:abc', aliases: ['$RCAnonymousID:abc', UID] }), UID);
  assert.equal(rcUserId({ type: 'X', app_user_id: '$RCAnonymousID:abc' }), null);
  assert.equal(rcUserId({ type: 'X', app_user_id: 'user_12345' }), null);
});

// ---- Paystack ----

const at = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 9, 0, 0);

test('months and years are calendar-correct, including month ends and leap years', () => {
  assert.equal(new Date(addInterval(at(2026, 1, 31), 'monthly')).toISOString().slice(0, 10), '2026-02-28');
  assert.equal(new Date(addInterval(at(2028, 1, 31), 'monthly')).toISOString().slice(0, 10), '2028-02-29');
  assert.equal(new Date(addInterval(at(2026, 12, 15), 'monthly')).toISOString().slice(0, 10), '2027-01-15');
  assert.equal(new Date(addInterval(at(2028, 2, 29), 'yearly')).toISOString().slice(0, 10), '2029-02-28');
  assert.equal(new Date(addInterval(at(2026, 11, 26), 'yearly')).toISOString().slice(0, 10), '2027-11-26');
});

test('a first payment gives a month of access plus a short grace for card retries', () => {
  const s = applyPaystackCharge(emptyState('paystack'), { paidAtMs: at(2026, 11, 26), interval: 'monthly' });
  assert.equal(s.status, 'active');
  assert.equal(s.periodEnd, addInterval(at(2026, 11, 26), 'monthly') + PAYSTACK_GRACE_MS);
});

test('renewing early extends from the old end; renewing late starts from the payment date', () => {
  const first = applyPaystackCharge(emptyState('paystack'), { paidAtMs: at(2026, 11, 1), interval: 'monthly' });
  const early = applyPaystackCharge(first, { paidAtMs: at(2026, 11, 20), interval: 'monthly' });
  assert.equal(early.periodEnd, addInterval(addInterval(at(2026, 11, 1), 'monthly'), 'monthly') + PAYSTACK_GRACE_MS);
  const late = applyPaystackCharge(first, { paidAtMs: at(2027, 3, 5), interval: 'yearly' });
  assert.equal(late.periodEnd, addInterval(at(2027, 3, 5), 'yearly') + PAYSTACK_GRACE_MS);
});

test('cancelling keeps access to the end; a failed payment is a grace state; neither shortens the period', () => {
  const paid = applyPaystackCharge(emptyState('paystack'), { paidAtMs: at(2026, 11, 26), interval: 'monthly' });
  assert.equal(applyPaystackCancel(paid).periodEnd, paid.periodEnd);
  assert.equal(applyPaystackCancel(paid).status, 'canceled');
  assert.equal(applyPaystackPaymentFailed(paid).status, 'grace');
  assert.equal(applyPaystackPaymentFailed(applyPaystackCancel(paid)).status, 'canceled');
  assert.equal(applyPaystackPaymentFailed(emptyState('paystack')).status, 'expired');
});

test('the subscription code is kept for managing it, and a later next-payment date extends access', () => {
  const paid = applyPaystackCharge(emptyState('paystack'), { paidAtMs: at(2026, 11, 26), interval: 'monthly' });
  const sub = applyPaystackSubscription(paid, { code: 'SUB_abc', nextPaymentMs: addInterval(at(2026, 11, 26), 'monthly') + 2 * DAY });
  assert.equal(sub.externalRef, 'SUB_abc');
  assert.ok(sub.periodEnd! > paid.periodEnd!);
  const noDate = applyPaystackSubscription(sub, { code: undefined, nextPaymentMs: null });
  assert.equal(noDate.externalRef, 'SUB_abc');
  assert.equal(noDate.periodEnd, sub.periodEnd);
});

test('webhook signatures: only the exact body signed with our secret passes', () => {
  const body = Buffer.from('{"event":"charge.success","data":{"reference":"r1"}}');
  const sign = (b: Buffer | string, secret: string) => crypto.createHmac('sha512', secret).update(b).digest('hex');
  assert.equal(verifyPaystackSignature(body, sign(body, 'sk_test_x'), 'sk_test_x'), true);
  assert.equal(verifyPaystackSignature(body, sign(body, 'other'), 'sk_test_x'), false);
  assert.equal(verifyPaystackSignature(Buffer.from('{"event":"charge.success","data":{"reference":"r2"}}'), sign(body, 'sk_test_x'), 'sk_test_x'), false);
  assert.equal(verifyPaystackSignature(body, 'not-hex', 'sk_test_x'), false);
  assert.equal(verifyPaystackSignature(body, undefined, 'sk_test_x'), false);
  assert.equal(verifyPaystackSignature(body, sign(body, ''), ''), false); // no secret configured: refuse everything
  assert.equal(verifyPaystackSignature(body, sign(body, 'sk_test_x').slice(0, 20), 'sk_test_x'), false);
});

test('secrets compare safely at any length', () => {
  assert.equal(safeEqual('Bearer abc', 'Bearer abc'), true);
  assert.equal(safeEqual('Bearer abc', 'Bearer abd'), false);
  assert.equal(safeEqual('x', 'a-much-longer-value'), false);
  assert.equal(safeEqual('', ''), true);
});

test('Paystack events are read defensively', () => {
  const f = paystackFacts({
    event: 'charge.success',
    data: { status: 'success', reference: 'ref_1', paid_at: '2026-11-26T09:00:00.000Z', customer: { email: 'Ada@Example.com' },
      metadata: JSON.stringify({ userId: UID, planKey: 'monthly' }), plan: { plan_code: 'PLN_m' } },
  });
  assert.deepEqual([f.event, f.status, f.reference, f.email, f.userId, f.planKey, f.planCode], ['charge.success', 'success', 'ref_1', 'ada@example.com', UID, 'monthly', 'PLN_m']);
  assert.equal(f.paidAtMs, Date.UTC(2026, 10, 26, 9));
  const g = paystackFacts({ event: 'invoice.payment_failed', data: { subscription: { subscription_code: 'SUB_1', next_payment_date: '2026-12-26T00:00:00.000Z', customer: { email: 'a@b.co' } } } });
  assert.equal(g.subscriptionCode, 'SUB_1');
  assert.equal(g.email, 'a@b.co');
  assert.equal(paystackFacts({ data: { paid_at: 'garbage' } }).paidAtMs, undefined);
  assert.doesNotThrow(() => paystackFacts(null));
});

test('only our two plans count as a subscription', () => {
  const plans = { monthly: 'PLN_m', yearly: 'PLN_y' };
  assert.equal(intervalFor({ planKey: 'yearly' }, plans), 'yearly');
  assert.equal(intervalFor({ planCode: 'PLN_m' }, plans), 'monthly');
  assert.equal(intervalFor({ planCode: 'PLN_other' }, plans), null);
  assert.equal(intervalFor({}, plans), null);
  assert.equal(intervalFor({ planKey: 'lifetime' }, plans), null);
});
