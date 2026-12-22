import { Platform } from 'react-native';

// Until you put your own AdMob unit ids in .env, Google's TEST ads are used. Test ads earn nothing, and showing
// real ads while testing on your own phone can get an AdMob account suspended.
const TEST = Platform.select({
  ios: { banner: 'ca-app-pub-3940256099942544/2934735716', rewarded: 'ca-app-pub-3940256099942544/1712485313' },
  default: { banner: 'ca-app-pub-3940256099942544/6300978111', rewarded: 'ca-app-pub-3940256099942544/5224354917' },
})!;

export const ADS_ENABLED = process.env.EXPO_PUBLIC_ADS_ENABLED !== 'false';
export const BANNER_UNIT = (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_BANNER_IOS : process.env.EXPO_PUBLIC_ADMOB_BANNER_ANDROID) || TEST.banner;
export const REWARDED_UNIT = (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_REWARDED_IOS : process.env.EXPO_PUBLIC_ADMOB_REWARDED_ANDROID) || TEST.rewarded;
