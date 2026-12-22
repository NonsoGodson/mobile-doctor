import { isWeb } from './isWeb';

// Web only. Lets the installed app open while offline, so a reading can still be saved on the device.
// It holds only the account's id and email, never a token, and is wiped on sign-out.
const KEY = 'md.lastUser';
export interface CachedUser { id: string; email: string; emailVerified: boolean }

export function saveLastUser(u: CachedUser) {
  if (!isWeb) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ id: u.id, email: u.email, emailVerified: u.emailVerified }));
  } catch { /* storage may be blocked */ }
}
export function loadLastUser(): CachedUser | null {
  if (!isWeb) return null;
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    return v && typeof v.id === 'string' && typeof v.email === 'string' ? { ...v, emailVerified: !!v.emailVerified } : null;
  } catch {
    return null;
  }
}
export function clearLastUser() {
  if (!isWeb) return;
  try { window.localStorage.removeItem(KEY); } catch { /* ignore */ }
}
