import mobileAds, { AdsConsent, MaxAdContentRating } from 'react-native-google-mobile-ads';
import { ADS_ENABLED } from './config';
import { useAds } from './state';

let started = false;

/** Asks for the person's ad choices where the law needs it, then starts the ad system. Safe to call more than once. */
export async function initAds(): Promise<void> {
  if (!ADS_ENABLED || started) return;
  started = true;
  try {
    await mobileAds().setRequestConfiguration({ maxAdContentRating: MaxAdContentRating.PG });
    await AdsConsent.gatherConsent();
    const info = await AdsConsent.getConsentInfo();
    if (!info.canRequestAds) return;
    await mobileAds().initialize();
    useAds.setState({ ready: true });
  } catch {
    started = false; // try again next time the app starts; the app works without ads
  }
}
