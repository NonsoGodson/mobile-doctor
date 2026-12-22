import { create } from 'zustand';
import { billingApi } from './api';
import type { BillingStatus } from './types';

interface State {
  status: BillingStatus | null;
  load(force?: boolean): Promise<void>;
  /** After a purchase the store tells our server a moment later, so check for up to 20 seconds. */
  waitForPremium(timeoutMs?: number): Promise<boolean>;
  reset(): void;
}

export const useBilling = create<State>((set, get) => ({
  status: null,
  async load(force = false) {
    if (get().status && !force) return;
    try {
      set({ status: await billingApi.status() });
    } catch {
      /* keep what we had; the server still decides */
    }
  },
  async waitForPremium(timeoutMs = 20_000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      await get().load(true);
      if (get().status?.tier === 'premium') return true;
      await new Promise((r) => setTimeout(r, 2000));
    }
    return false;
  },
  reset: () => set({ status: null }),
}));
