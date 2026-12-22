import React from 'react';
import { View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import { useBilling } from '../billing/store';
import { ADS_ENABLED, BANNER_UNIT } from './config';
import { useAds } from './state';

/**
 * A banner for free accounts, placed only on calm screens. It is never put on urgent alerts, the emergency button,
 * the heart check, adding a reading, or the Premium and Settings screens. Hidden while the plan is still loading.
 */
export function AdBanner({ hidden }: { hidden?: boolean }) {
  const tier = useBilling((s) => s.status?.tier);
  const ready = useAds((s) => s.ready);
  if (!ADS_ENABLED || !ready || tier !== 'free' || hidden) return null;
  return (
    <View accessibilityLabel="Advertisement" style={{ alignItems: 'center', minHeight: 50 }}>
      <BannerAd unitId={BANNER_UNIT} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} requestOptions={{ requestNonPersonalizedAdsOnly: true }} />
    </View>
  );
}
