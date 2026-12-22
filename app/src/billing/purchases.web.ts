import { billingApi } from './api';
import type { PurchaseProvider } from './types';

/** Web subscriptions through Paystack. The person pays on Paystack's page and comes back here. */
export const purchases: PurchaseProvider = {
  canRestore: false,
  async init() {},
  async options() {
    const r = await billingApi.plans();
    return r.plans.map((p) => ({ id: p.key, title: p.key === 'yearly' ? 'Yearly' : 'Monthly', price: p.price, period: p.period, best: p.key === 'yearly' }));
  },
  async buy(id) {
    const { url } = await billingApi.checkout(id as 'monthly' | 'yearly');
    window.location.assign(url);
    return 'redirected';
  },
  async restore() {},
  async manage() {
    const { url } = await billingApi.manage();
    window.open(url, '_blank', 'noopener');
  },
  async reset() {},
};

/** Paystack sends the person back to /?checkout=return&reference=...  Confirm that payment right away, then tidy the address. */
export async function handleCheckoutReturn(): Promise<boolean> {
  const params = new URLSearchParams(window.location.search);
  if (params.get('checkout') !== 'return') return false;
  const reference = params.get('reference') ?? params.get('trxref');
  window.history.replaceState({}, '', window.location.pathname);
  if (!reference) return false;
  try {
    await billingApi.verify(reference);
    return true;
  } catch {
    return false; // the webhook will still unlock it; this only makes it faster
  }
}
