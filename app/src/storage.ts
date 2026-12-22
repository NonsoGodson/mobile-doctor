import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export const KEYS = {
  refresh: 'md.refreshToken',
  biometric: 'md.biometricEnabled',
  onboarded: 'md.onboarded',
  units: 'md.units',
  emergency: 'md.emergencyNumber',
  syncOn: 'md.healthSyncOn',
  syncAt: 'md.healthSyncAt',
} as const;

// Native: Keychain / Keystore via expo-secure-store.
// Web: localStorage, for harmless settings only. The web sign-in lives in an httpOnly cookie that scripts cannot read.
const isWeb = Platform.OS === 'web';

export const storage = {
  async get(key: string): Promise<string | null> {
    return isWeb ? window.localStorage.getItem(key) : SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string): Promise<void> {
    if (isWeb) window.localStorage.setItem(key, value);
    else await SecureStore.setItemAsync(key, value);
  },
  async remove(key: string): Promise<void> {
    if (isWeb) window.localStorage.removeItem(key);
    else await SecureStore.deleteItemAsync(key);
  },
};
