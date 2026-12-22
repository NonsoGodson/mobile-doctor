// Android emulator: http://10.0.2.2:4000 · physical phone: http://<your-computer-LAN-IP>:4000
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';
export const CONSENT_VERSION = '1.0';

// Shown on the Premium screen, as the stores require. Set these to your real pages.
export const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL ?? '';
export const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL ?? '';

// Store pages, shown as "Get the app" buttons on the website. The Google Play page exists once the app is published.
// The App Store link has no default: Apple gives you the address (https://apps.apple.com/app/id...) when the app is created.
export const PLAY_STORE_URL = process.env.EXPO_PUBLIC_PLAYSTORE_URL || 'https://play.google.com/store/apps/details?id=com.easelifeventures.mobiledoctor';
export const APP_STORE_URL = process.env.EXPO_PUBLIC_APPSTORE_URL ?? '';
