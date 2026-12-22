import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';

// Biometrics only unlock the app. They are never used to measure health.
export async function biometricsAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const [hardware, enrolled] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ]);
  return hardware && enrolled;
}

export async function authenticate(reason: string): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: reason,
    cancelLabel: 'Cancel',
    disableDeviceFallback: false, // allow device passcode if biometrics fail
  });
  return result.success;
}
