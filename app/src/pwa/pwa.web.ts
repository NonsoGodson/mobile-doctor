export interface PwaState {
  online: boolean;
  updateReady: boolean; // a new version is downloaded and waiting
  installable: boolean; // the browser offered "install" and the person has not said no
  iosHint: boolean; // iPhones and iPads cannot be prompted: show how to use Add to Home Screen
}

const DISMISS_KEY = 'md.pwa.installDismissed'; // a harmless preference, nothing personal
const listeners = new Set<() => void>();
let state: PwaState = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  updateReady: false,
  installable: false,
  iosHint: false,
};
let installPrompt: any = null;
let waiting: ServiceWorker | null = null;
let started = false;
let applying = false;

function set(patch: Partial<PwaState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const dismissed = () => {
  try { return window.localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
};
const standalone = () => !!window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;

async function register() {
  try {
    const reg = await navigator.serviceWorker.register('/sw.js');
    const offer = (w: ServiceWorker | null) => {
      if (w && navigator.serviceWorker.controller) { // a controller means this is an update, not the first install
        waiting = w;
        set({ updateReady: true });
      }
    };
    offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (applying) window.location.reload(); // only when the person asked for the update
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  } catch {
    /* the app works without it */
  }
}

export const pwa = {
  getState: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  start() {
    if (started || typeof window === 'undefined') return;
    started = true;
    window.addEventListener('online', () => set({ online: true }));
    window.addEventListener('offline', () => set({ online: false }));
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); // we show our own, calmer prompt
      installPrompt = e;
      if (!dismissed() && !standalone()) set({ installable: true });
    });
    window.addEventListener('appinstalled', () => { installPrompt = null; set({ installable: false, iosHint: false }); });
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && !standalone() && !dismissed()) set({ iosHint: true });
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') register();
  },
  async install() {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice?.catch(() => {});
    installPrompt = null;
    set({ installable: false });
  },
  dismissInstall() {
    try { window.localStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ }
    set({ installable: false, iosHint: false });
  },
  applyUpdate() {
    applying = true;
    waiting?.postMessage({ type: 'SKIP_WAITING' });
  },
};
