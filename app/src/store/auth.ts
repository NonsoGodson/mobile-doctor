import { create } from 'zustand';
import { api, refreshOutcome, refreshSession, setAccessToken } from '../api/client';
import { authenticate, biometricsAvailable } from '../biometrics';
import { CONSENT_VERSION } from '../config';
import { isWeb } from '../isWeb';
import { clearLastUser, loadLastUser, saveLastUser } from '../lastUser';
import { offlineQueue } from '../offline/queue';
import { KEYS, storage } from '../storage';

type Status = 'loading' | 'signedOut' | 'locked' | 'signedIn';
export interface User { id: string; email: string; emailVerified: boolean }
interface Session { user: User; accessToken: string; refreshToken?: string } // web: no refresh token in the body

interface AuthState {
  status: Status;
  user: User | null;
  onboarded: boolean;
  biometricEnabled: boolean;
  init(): Promise<void>;
  completeOnboarding(): Promise<void>;
  register(email: string, password: string): Promise<void>;
  login(email: string, password: string): Promise<void>;
  unlock(): Promise<boolean>;
  logout(): Promise<void>;
  setBiometric(enabled: boolean): Promise<boolean>;
  deleteAccount(password: string): Promise<void>;
  verifyEmail(code: string): Promise<void>;
  resendVerification(): Promise<void>;
  forgotPassword(email: string): Promise<void>;
  resetPassword(email: string, code: string, newPassword: string): Promise<void>;
}

export const useAuth = create<AuthState>((set) => {
  async function applySession(s: Session) {
    setAccessToken(s.accessToken);
    if (s.refreshToken) await storage.set(KEYS.refresh, s.refreshToken); // phones only
    saveLastUser(s.user);
    set({ user: s.user, status: 'signedIn' });
  }
  async function clearSession() {
    setAccessToken(null);
    await storage.remove(KEYS.refresh);
    await storage.remove(KEYS.biometric);
    clearLastUser();
    set({ user: null, status: 'signedOut', biometricEnabled: false });
  }
  async function restore(): Promise<boolean> {
    if (!(await refreshSession())) return false;
    const { user } = await api<{ user: User }>('/me');
    set({ user, status: 'signedIn' });
    return true;
  }

  return {
    status: 'loading',
    user: null,
    onboarded: false,
    biometricEnabled: false,

    async init() {
      if (isWeb) {
        window.localStorage.removeItem(KEYS.refresh); // older web builds kept it here; it now lives in an httpOnly cookie
        set({ onboarded: (await storage.get(KEYS.onboarded)) === '1' });
        const outcome = await refreshOutcome();
        if (outcome === 'ok') {
          try {
            const { user } = await api<User & { user?: never }>('/me').then((r: any) => r as { user: User });
            saveLastUser(user);
            return set({ user, status: 'signedIn' });
          } catch { /* fall through */ }
        }
        if (outcome === 'offline') {
          const cached = loadLastUser(); // no connection: open anyway, so readings can still be saved on the device
          if (cached) return set({ user: cached, status: 'signedIn' });
        }
        return set({ status: 'signedOut' });
      }
      const [onboarded, refresh, bio] = await Promise.all([
        storage.get(KEYS.onboarded),
        storage.get(KEYS.refresh),
        storage.get(KEYS.biometric),
      ]);
      const biometricEnabled = bio === '1' && (await biometricsAvailable());
      set({ onboarded: onboarded === '1', biometricEnabled });
      if (!refresh) return set({ status: 'signedOut' });
      if (biometricEnabled) return set({ status: 'locked' });
      set({ status: (await restore().catch(() => false)) ? 'signedIn' : 'signedOut' });
    },

    async completeOnboarding() {
      await storage.set(KEYS.onboarded, '1');
      set({ onboarded: true });
    },

    async register(email, password) {
      const s = await api<Session>('/auth/register', {
        method: 'POST',
        auth: false,
        body: {
          email,
          password,
          consents: { terms: true, privacy: true, healthData: true },
          consentVersion: CONSENT_VERSION,
        },
      });
      await applySession(s);
    },

    async login(email, password) {
      await applySession(await api<Session>('/auth/login', { method: 'POST', auth: false, body: { email, password } }));
    },

    async unlock() {
      if (!(await authenticate('Unlock Mobile Doctor'))) return false;
      const ok = await restore().catch(() => false);
      if (!ok) await clearSession();
      return ok;
    },

    async logout() {
      if (isWeb) {
        await api('/auth/logout', { method: 'POST', auth: false }).catch(() => {}); // the server clears the cookie
      } else {
        const refreshToken = await storage.get(KEYS.refresh);
        if (refreshToken) await api('/auth/logout', { method: 'POST', auth: false, body: { refreshToken } }).catch(() => {});
      }
      await offlineQueue?.clearAll().catch(() => {}); // signing out on purpose removes unsent readings from this device
      await clearSession();
    },

    async setBiometric(enabled) {
      if (enabled) {
        if (!(await biometricsAvailable())) return false;
        if (!(await authenticate('Turn on biometric unlock'))) return false;
        await storage.set(KEYS.biometric, '1');
      } else {
        await storage.remove(KEYS.biometric);
      }
      set({ biometricEnabled: enabled });
      return true;
    },

    async verifyEmail(code) {
      await api('/auth/verify-email', { method: 'POST', body: { code } });
      set((s) => ({ user: s.user ? { ...s.user, emailVerified: true } : s.user }));
    },

    async resendVerification() {
      await api('/auth/resend-verification', { method: 'POST' });
    },

    async forgotPassword(email) {
      await api('/auth/forgot-password', { method: 'POST', auth: false, body: { email } });
    },

    async resetPassword(email, code, newPassword) {
      await api('/auth/reset-password', { method: 'POST', auth: false, body: { email, code, newPassword } });
    },

    async deleteAccount(password) {
      await api('/me', { method: 'DELETE', body: { password } });
      await offlineQueue?.clearAll().catch(() => {});
      await clearSession();
    },
  };
});
