import type { BillingStatus } from './types';

// The server enforces every limit. These helpers only let the screens explain a lock before the person hits it.
export const FREE_TREND_DAYS = 7;

export const isPremiumRequired = (e: unknown): boolean => (e as any)?.status === 402 && (e as any)?.code === 'premium_required';

export const FREE_MEDICATIONS = 2;

/** True while a watched video still unlocks the long charts. */
export const hasTrendPass = (s: Pick<BillingStatus, 'rewards'> | null | undefined, now = Date.now()): boolean =>
  !!s?.rewards?.trendPassUntil && Date.parse(s.rewards.trendPassUntil) > now;

export const trendLocked = (tier: BillingStatus['tier'] | undefined, days: number, pass = false): boolean =>
  tier === 'free' && !pass && days > FREE_TREND_DAYS;

export function describeSubscription(s: Pick<BillingStatus, 'tier' | 'status' | 'premiumUntil' | 'renews'>, formatDate: (iso: string) => string): string {
  if (s.tier !== 'premium') return 'You are on the free plan.';
  const when = s.premiumUntil ? formatDate(s.premiumUntil) : '';
  if (s.status === 'grace') return `Your payment did not go through. Premium continues until ${when} while we retry. Please update your payment method.`;
  if (s.renews) return `Premium is on. It renews on ${when}.`;
  return `Premium is on until ${when}. It will not renew.`;
}

/** The auto-renewal wording stores and consumer rules expect to see next to the price. */
export function renewalDisclosure(web: boolean): string {
  return web
    ? 'Your subscription renews automatically each period until you cancel. You can cancel at any time from Manage subscription, and you keep Premium until the end of the period you have paid for.'
    : 'Payment is charged to your Apple ID or Google Play account when you confirm. The subscription renews automatically unless you cancel at least 24 hours before the end of the current period. Manage or cancel it in your App Store or Google Play account settings.';
}
