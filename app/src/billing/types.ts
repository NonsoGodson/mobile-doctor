export interface BillingStatus {
  tier: 'free' | 'premium';
  status: string; // free, active, canceled, grace, expired
  premiumUntil: string | null;
  renews: boolean;
  source: string | null;
  limits: { trendDaysMax: number; cameraSavesPer30Days: number; medicationsMax: number };
  usage: { cameraSavesLast30: number };
  /** Perks earned by watching a rewarded video. */
  rewards: { cameraCredits: number; trendPassUntil: string | null };
  webCheckout: boolean;
}

export interface PurchaseOption {
  id: string;
  title: string;
  price: string; // always the store's own localised text on phones, never one we type in
  period: string; // month or year
  best?: boolean;
}

export type BuyResult = 'purchased' | 'cancelled' | 'redirected';

/** Phones buy through the App Store or Google Play. The web buys through Paystack. Same shape, two files. */
export interface PurchaseProvider {
  canRestore: boolean;
  init(userId: string): Promise<void>;
  options(): Promise<PurchaseOption[]>;
  buy(optionId: string): Promise<BuyResult>;
  restore(): Promise<void>;
  manage(): Promise<void>;
  reset(): Promise<void>;
}
