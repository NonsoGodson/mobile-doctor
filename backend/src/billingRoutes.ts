import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from './config.js';
import { pool } from './db.js';
import { HttpError } from './errors.js';
import { requireAuth, type AuthedRequest } from './middleware.js';
import {
  FREE_LIMITS, applyPaystackCancel, applyPaystackCharge, applyPaystackPaymentFailed, applyPaystackSubscription, applyRevenueCatEvent,
  emptyState, intervalFor, paystackFacts, rcUserId, safeEqual, verifyPaystackSignature, type PaystackFacts, type RcEvent,
} from './billing.js';
import { formatPlan, makePaystack, PaystackError, paystackReady } from './paystack.js';
import { loadRewards } from './rewards.js';
import { loadEntitlement, loadStates, recordEvent, saveState, withUserLock } from './subscriptions.js';

const cfg = {
  secretKey: config.billing.paystackSecret,
  planMonthly: config.billing.planMonthly,
  planYearly: config.billing.planYearly,
  webAppUrl: config.billing.webAppUrl,
};
const paystack = makePaystack(cfg);
const plans = { monthly: cfg.planMonthly, yearly: cfg.planYearly };

export const billingRouter = Router();
const userLimit = (rateLimit as any)({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false });

const asHttp = (e: unknown): never => {
  if (e instanceof PaystackError) throw new HttpError(502, 'The payment service is not responding. Please try again in a moment.');
  throw e;
};

// ---- what the app asks ----------------------------------------------------------------------

billingRouter.get('/status', requireAuth, userLimit, async (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const ent = await loadEntitlement(userId);
  const used = await pool.query(
    `select count(*)::int as n from vitals
      where user_id = $1 and source = 'camera' and type = 'heart_rate' and created_at > now() - interval '30 days'`,
    [userId],
  );
  const rewards = await loadRewards(userId);
  res.json({
    tier: ent.premium ? 'premium' : 'free',
    status: ent.status,
    premiumUntil: ent.until && ent.premium ? new Date(ent.until).toISOString() : null,
    renews: ent.premium && ent.status === 'active',
    source: ent.source,
    limits: FREE_LIMITS,
    usage: { cameraSavesLast30: used.rows[0].n },
    rewards: { cameraCredits: rewards.cameraCredits, trendPassUntil: rewards.trendPassUntil ? new Date(rewards.trendPassUntil).toISOString() : null },
    webCheckout: paystackReady(cfg),
  });
});

let planCache: { at: number; value: unknown } | null = null;

billingRouter.get('/plans', requireAuth, userLimit, async (_req, res) => {
  if (!paystackReady(cfg)) return res.json({ configured: false, plans: [] });
  if (planCache && Date.now() - planCache.at < 10 * 60_000) return res.json(planCache.value);
  try {
    const items = await Promise.all((['monthly', 'yearly'] as const).map(async (key) => ({ key, ...formatPlan(await paystack.plan(plans[key])) })));
    const value = { configured: true, plans: items };
    planCache = { at: Date.now(), value };
    res.json(value);
  } catch (e) {
    asHttp(e);
  }
});

billingRouter.post('/paystack/checkout', requireAuth, userLimit, async (req, res) => {
  if (!paystackReady(cfg)) throw new HttpError(503, 'Web payments are not set up yet');
  const { plan } = z.object({ plan: z.enum(['monthly', 'yearly']) }).parse(req.body);
  const userId = (req as AuthedRequest).userId;
  const ent = await loadEntitlement(userId);
  if (ent.premium && ent.status === 'active') throw new HttpError(409, 'You already have Premium, and it renews by itself.');
  const { rows } = await pool.query('select email from users where id = $1', [userId]);
  if (!rows[0]) throw new HttpError(404, 'Account not found');
  try {
    const init = await paystack.initialize({ email: rows[0].email, userId, planKey: plan });
    res.json({ url: init.authorization_url, reference: init.reference });
  } catch (e) {
    asHttp(e);
  }
});

// After paying, the web app asks us to check straight away, instead of waiting for the webhook.
billingRouter.post('/paystack/verify', requireAuth, userLimit, async (req, res) => {
  if (!paystackReady(cfg)) throw new HttpError(503, 'Web payments are not set up yet');
  const { reference } = z.object({ reference: z.string().min(5).max(120) }).parse(req.body);
  const userId = (req as AuthedRequest).userId;
  let tx: unknown;
  try {
    tx = await paystack.verify(reference);
  } catch (e) {
    return asHttp(e);
  }
  const facts = paystackFacts({ event: 'charge.success', data: tx });
  if (facts.status !== 'success') throw new HttpError(409, 'That payment has not gone through yet.');
  const { rows } = await pool.query('select email from users where id = $1', [userId]);
  // Someone else's payment reference must never unlock this account.
  const mine = facts.userId === userId || (!facts.userId && !!facts.email && facts.email === String(rows[0]?.email).toLowerCase());
  if (!mine) throw new HttpError(403, 'That payment belongs to a different account.');
  await applyPaystackFacts(userId, facts);
  res.json({ ok: true });
});

billingRouter.get('/paystack/manage', requireAuth, userLimit, async (req, res) => {
  const states = await loadStates((req as AuthedRequest).userId);
  const code = states.find((s) => s.source === 'paystack')?.externalRef;
  if (!code) throw new HttpError(404, 'No web subscription was found on this account.');
  try {
    const data = await paystack.manageLink(code);
    res.json({ url: data.link });
  } catch (e) {
    asHttp(e);
  }
});

// ---- what the payment providers tell us -----------------------------------------------------

async function applyPaystackFacts(userId: string, f: PaystackFacts) {
  await withUserLock(userId, async (q) => {
    const states = await loadStates(userId, q);
    let state = states.find((s) => s.source === 'paystack') ?? emptyState('paystack');
    switch (f.event) {
      case 'charge.success': {
        if (f.status !== 'success' || !f.reference) return;
        const interval = intervalFor(f, plans);
        if (!interval) return; // a one-off payment or someone else's plan
        // Each charge may extend access once, however many times Paystack (or the app) tells us about it.
        if (!(await recordEvent(q, 'paystack', `charge.success:${f.reference}`, userId))) return;
        state = applyPaystackCharge(state, { paidAtMs: f.paidAtMs ?? Date.now(), interval });
        break;
      }
      case 'subscription.create':
        state = applyPaystackSubscription(state, { code: f.subscriptionCode, nextPaymentMs: f.nextPaymentMs });
        break;
      case 'subscription.disable':
      case 'subscription.not_renew':
        state = applyPaystackCancel(state);
        break;
      case 'invoice.payment_failed':
        state = applyPaystackPaymentFailed(state);
        break;
      default:
        return;
    }
    await saveState(q, userId, state);
  });
}

async function resolvePaystackUser(f: PaystackFacts): Promise<string | null> {
  if (f.userId) {
    const r = await pool.query('select id from users where id = $1', [f.userId]).catch(() => ({ rows: [] as any[] }));
    if (r.rows[0]) return r.rows[0].id;
  }
  if (f.email) return (await pool.query('select id from users where email = $1', [f.email])).rows[0]?.id ?? null;
  return null;
}

billingRouter.post('/paystack/webhook', async (req, res) => {
  if (!config.billing.paystackSecret) throw new HttpError(503, 'Web payments are not set up yet');
  const raw: Buffer | undefined = (req as any).rawBody;
  if (!raw || !verifyPaystackSignature(raw, req.headers['x-paystack-signature'] as string | undefined, config.billing.paystackSecret)) {
    throw new HttpError(401, 'Bad signature');
  }
  const facts = paystackFacts(req.body);
  const userId = await resolvePaystackUser(facts);
  if (userId) await applyPaystackFacts(userId, facts);
  res.json({ ok: true }); // always 200 for a valid signature, so Paystack does not keep retrying events we do not need
});

billingRouter.post('/revenuecat/webhook', async (req, res) => {
  const expected = config.billing.rcWebhookAuth;
  if (!expected) throw new HttpError(503, 'Subscriptions are not set up yet');
  if (!safeEqual(String(req.headers.authorization ?? ''), expected)) throw new HttpError(401, 'Unauthorized');

  const event = z.object({ event: z.object({ type: z.string() }).passthrough() }).parse(req.body).event as unknown as RcEvent;
  const userId = rcUserId(event);
  if (!userId) return res.json({ ok: true, ignored: 'not one of our accounts' });
  const exists = await pool.query('select 1 from users where id = $1', [userId]);
  if (!exists.rowCount) return res.json({ ok: true, ignored: 'unknown account' });

  const outcome = await withUserLock(userId, async (q) => {
    const state = (await loadStates(userId, q)).find((s) => s.source === 'revenuecat') ?? emptyState('revenuecat');
    const result = applyRevenueCatEvent(state, event, { allowSandbox: config.billing.allowSandbox });
    if (result.applied) {
      await saveState(q, userId, result.state);
      if (event.id) await recordEvent(q, 'revenuecat', event.id, userId);
    }
    return result;
  });
  res.json({ ok: true, applied: outcome.applied, ...(outcome.reason ? { ignored: outcome.reason } : {}) });
});
