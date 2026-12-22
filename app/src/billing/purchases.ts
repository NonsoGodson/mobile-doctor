import { Linking, Platform } from 'react-native';
import Purchases, { type PurchasesPackage } from 'react-native-purchases';
import type { PurchaseProvider } from './types';

/**
 * App Store and Google Play subscriptions through RevenueCat. The app signs in to RevenueCat with OUR user id, so every
 * purchase is tied to the right account and our server hears about it through the RevenueCat webhook. The server, not this
 * file, decides who has Premium. Needs a development build (not Expo Go). The web version is purchases.web.ts.
 */
const apiKey = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_RC_APPLE_KEY : process.env.EXPO_PUBLIC_RC_GOOGLE_KEY;
let configured = false;
let packages = new Map<string, PurchasesPackage>();

const label = (type: string, fallback: string) => (type === 'ANNUAL' ? 'Yearly' : type === 'MONTHLY' ? 'Monthly' : fallback);

export const purchases: PurchaseProvider = {
  canRestore: true,

  async init(userId) {
    if (!apiKey) return; // not set up yet: the paywall will say plans are unavailable
    if (!configured) {
      Purchases.configure({ apiKey });
      configured = true;
    }
    await Purchases.logIn(userId);
  },

  async options() {
    if (!configured) return [];
    const offerings = await Purchases.getOfferings();
    const list = offerings.current?.availablePackages ?? [];
    packages = new Map(list.map((p) => [p.identifier, p]));
    return list.map((p) => ({
      id: p.identifier,
      title: label(p.packageType, p.product.title),
      price: p.product.priceString, // the store's own localised price
      period: p.packageType === 'ANNUAL' ? 'year' : p.packageType === 'MONTHLY' ? 'month' : '',
      best: p.packageType === 'ANNUAL',
    }));
  },

  async buy(id) {
    const pkg = packages.get(id);
    if (!pkg) throw new Error('That plan is no longer available. Please reopen this screen.');
    try {
      await Purchases.purchasePackage(pkg);
      return 'purchased';
    } catch (e: any) {
      if (e?.userCancelled) return 'cancelled';
      throw e;
    }
  },

  async restore() {
    if (configured) await Purchases.restorePurchases();
  },

  async manage() {
    const info = configured ? await Purchases.getCustomerInfo() : null;
    await Linking.openURL(
      info?.managementURL ??
        (Platform.OS === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions'),
    );
  },

  async reset() {
    if (configured) await Purchases.logOut().catch(() => {}); // fails harmlessly if nobody was signed in
  },
};

/** Web only. Nothing to do on phones. */
export async function handleCheckoutReturn(): Promise<boolean> {
  return false;
}
