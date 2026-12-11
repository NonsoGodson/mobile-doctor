// A thin Paystack client. `fetch` is passed in so it can be tested without the network.
export class PaystackError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface PaystackConfig {
  secretKey: string;
  planMonthly: string;
  planYearly: string;
  webAppUrl: string;
  baseUrl?: string;
}

export const planCode = (cfg: PaystackConfig, key: 'monthly' | 'yearly') => (key === 'monthly' ? cfg.planMonthly : cfg.planYearly);
export const paystackReady = (cfg: PaystackConfig) => !!(cfg.secretKey && cfg.planMonthly && cfg.planYearly && cfg.webAppUrl);

export function makePaystack(cfg: PaystackConfig, fetchImpl: typeof fetch = fetch) {
  const base = cfg.baseUrl ?? 'https://api.paystack.co';
  async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
    const res = await fetchImpl(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${cfg.secretKey}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json: any = await res.json().catch(() => null);
    if (!res.ok || !json?.status) throw new PaystackError(json?.message ?? `Paystack returned ${res.status}`, res.status);
    return json.data;
  }
  return {
    plan: (code: string) => call('GET', `/plan/${encodeURIComponent(code)}`),
    verify: (reference: string) => call('GET', `/transaction/verify/${encodeURIComponent(reference)}`),
    manageLink: (subscriptionCode: string) => call('GET', `/subscription/${encodeURIComponent(subscriptionCode)}/manage/link`),
    /** Starts a subscription payment. The plan decides the amount; the amount is sent too as Paystack asks for one. */
    async initialize(o: { email: string; userId: string; planKey: 'monthly' | 'yearly' }) {
      const code = planCode(cfg, o.planKey);
      const plan = await call('GET', `/plan/${encodeURIComponent(code)}`);
      return call('POST', '/transaction/initialize', {
        email: o.email,
        amount: plan.amount,
        plan: code,
        callback_url: `${cfg.webAppUrl.replace(/\/$/, '')}/?checkout=return`,
        metadata: { userId: o.userId, planKey: o.planKey },
      });
    },
  };
}

/** "₦2,500" and "month" from a Paystack plan (amounts arrive in the smallest unit, such as kobo). */
export function formatPlan(plan: { amount: number; currency?: string; interval?: string }) {
  const major = plan.amount / 100;
  const price = new Intl.NumberFormat('en-NG', {
    style: 'currency', currency: plan.currency ?? 'NGN', minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
  }).format(major);
  const period = plan.interval === 'annually' ? 'year' : plan.interval === 'monthly' ? 'month' : (plan.interval ?? 'period');
  return { price, period };
}
