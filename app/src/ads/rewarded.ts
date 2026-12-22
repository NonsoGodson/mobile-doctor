import { AdEventType, RewardedAd, RewardedAdEventType } from 'react-native-google-mobile-ads';
import { REWARDED_UNIT } from './config';
import { useAds } from './state';

export type ShowResult = 'earned' | 'closed' | 'unavailable';

/**
 * Plays one rewarded video. Resolves 'earned' only when the person watched to the end. The reward itself is
 * granted by Google telling OUR SERVER (see the backend /ads/ssv), not by this result, so it cannot be faked here.
 */
export function showRewarded(userId: string, kind: string): Promise<ShowResult> {
  if (!useAds.getState().ready) return Promise.resolve('unavailable');
  return new Promise((resolve) => {
    const ad = RewardedAd.createForAdRequest(REWARDED_UNIT, {
      requestNonPersonalizedAdsOnly: true,
      serverSideVerificationOptions: { userId, customData: kind },
    });
    let earned = false;
    let done = false;
    const unsubs: (() => void)[] = [];
    const finish = (r: ShowResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      unsubs.forEach((u) => u());
      resolve(r);
    };
    const timer = setTimeout(() => finish('unavailable'), 15_000);
    unsubs.push(ad.addAdEventListener(RewardedAdEventType.LOADED, () => ad.show().catch(() => finish('unavailable'))));
    unsubs.push(ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => { earned = true; }));
    unsubs.push(ad.addAdEventListener(AdEventType.CLOSED, () => finish(earned ? 'earned' : 'closed')));
    unsubs.push(ad.addAdEventListener(AdEventType.ERROR, () => finish('unavailable')));
    ad.load();
  });
}
