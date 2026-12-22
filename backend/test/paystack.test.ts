import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPlan, makePaystack, PaystackError, paystackReady } from '../src/paystack.ts';

const cfg = { secretKey: 'sk_test_abc', planMonthly: 'PLN_m', planYearly: 'PLN_y', webAppUrl: 'https://app.example.com/' };

interface Call { url: string; method: string; auth: string; body: any }
function fakeFetch(responses: Record<string, { status?: number; json: unknown }>) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: any) => {
    const path = url.replace('https://api.paystack.co', '');
    calls.push({ url: path, method: init.method, auth: init.headers.Authorization, body: init.body ? JSON.parse(init.body) : undefined });
    const r = responses[`${init.method} ${path}`];
    if (!r) return { ok: false, status: 404, json: async () => ({ status: false, message: 'not found' }) };
    const status = r.status ?? 200;
    return { ok: status < 400, status, json: async () => r.json };
  }) as unknown as typeof fetch;
  return { impl, calls };
}

test('everything needed must be set before web payments switch on', () => {
  assert.equal(paystackReady(cfg), true);
  assert.equal(paystackReady({ ...cfg, secretKey: '' }), false);
  assert.equal(paystackReady({ ...cfg, planYearly: '' }), false);
  assert.equal(paystackReady({ ...cfg, webAppUrl: '' }), false);
});

test('starting a payment: the plan decides what is charged, and our user id travels in the metadata', async () => {
  const { impl, calls } = fakeFetch({
    'GET /plan/PLN_y': { json: { status: true, data: { amount: 2500000, currency: 'NGN', interval: 'annually' } } },
    'POST /transaction/initialize': { json: { status: true, data: { authorization_url: 'https://checkout.paystack.com/abc', reference: 'ref_1', access_code: 'x' } } },
  });
  const out = await makePaystack(cfg, impl).initialize({ email: 'ada@example.com', userId: 'u-1', planKey: 'yearly' });
  assert.equal(out.authorization_url, 'https://checkout.paystack.com/abc');
  const init = calls.find((c) => c.url === '/transaction/initialize')!;
  assert.equal(init.auth, 'Bearer sk_test_abc');
  assert.deepEqual(init.body, {
    email: 'ada@example.com', amount: 2500000, plan: 'PLN_y',
    callback_url: 'https://app.example.com/?checkout=return', metadata: { userId: 'u-1', planKey: 'yearly' },
  });
});

test('checking a payment and fetching a manage link call the right addresses', async () => {
  const { impl, calls } = fakeFetch({
    'GET /transaction/verify/ref%2F1': { json: { status: true, data: { status: 'success' } } },
    'GET /subscription/SUB_1/manage/link': { json: { status: true, data: { link: 'https://paystack.com/manage/xyz' } } },
  });
  const ps = makePaystack(cfg, impl);
  assert.equal((await ps.verify('ref/1')).status, 'success');
  assert.equal((await ps.manageLink('SUB_1')).link, 'https://paystack.com/manage/xyz');
  assert.deepEqual(calls.map((c) => c.method), ['GET', 'GET']);
});

test('errors from Paystack become a clear error, never a silent success', async () => {
  const { impl } = fakeFetch({
    'GET /plan/PLN_m': { status: 400, json: { status: false, message: 'Plan not found' } },
    'GET /transaction/verify/r': { status: 200, json: { status: false, message: 'Transaction reference not found' } },
  });
  const ps = makePaystack(cfg, impl);
  await assert.rejects(ps.plan('PLN_m'), (e: any) => e instanceof PaystackError && /Plan not found/.test(e.message) && e.status === 400);
  await assert.rejects(ps.verify('r'), /reference not found/);
  const down = makePaystack(cfg, (async () => ({ ok: false, status: 503, json: async () => { throw new Error('not json'); } })) as any);
  await assert.rejects(down.plan('PLN_m'), /503/);
});

test('prices are shown in naira from the plan itself, so the screen can never disagree with the charge', () => {
  assert.match(formatPlan({ amount: 250000, currency: 'NGN', interval: 'monthly' }).price, /2,500/);
  assert.equal(formatPlan({ amount: 250000, currency: 'NGN', interval: 'monthly' }).period, 'month');
  assert.equal(formatPlan({ amount: 2500000, currency: 'NGN', interval: 'annually' }).period, 'year');
  assert.match(formatPlan({ amount: 249950, currency: 'NGN', interval: 'monthly' }).price, /2,499\.50/);
});
