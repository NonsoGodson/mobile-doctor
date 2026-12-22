import { api } from '../api/client';
import type { BillingStatus } from './types';

export const billingApi = {
  status: () => api<BillingStatus>('/billing/status'),
  plans: () => api<{ configured: boolean; plans: { key: 'monthly' | 'yearly'; price: string; period: string }[] }>('/billing/plans'),
  checkout: (plan: 'monthly' | 'yearly') => api<{ url: string; reference: string }>('/billing/paystack/checkout', { method: 'POST', body: { plan } }),
  verify: (reference: string) => api<{ ok: true }>('/billing/paystack/verify', { method: 'POST', body: { reference } }),
  manage: () => api<{ url: string }>('/billing/paystack/manage'),
};
