import { API_URL } from '../config';
import { isWeb } from '../isWeb';
import { KEYS, storage } from '../storage';

let accessToken: string | null = null;

export const setAccessToken = (t: string | null) => {
  accessToken = t;
};

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

type Options = Omit<RequestInit, 'body'> & { body?: unknown; auth?: boolean };

async function send(path: string, { body, auth = true, headers, ...rest }: Options) {
  const h: Record<string, string> = { 'Content-Type': 'application/json', ...(headers as any) };
  if (auth && accessToken) h.Authorization = `Bearer ${accessToken}`;
  if (isWeb) h['X-Client'] = 'web'; // tells the server to use the cookie session, and to check our origin
  return fetch(`${API_URL}${path}`, {
    ...rest,
    ...(isWeb ? { credentials: 'include' as const } : {}),
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export type RefreshOutcome = 'ok' | 'denied' | 'offline';

/** True when a request failed because of the connection (not because the server said no). */
export function isNetworkError(e: unknown): boolean {
  return !(e instanceof ApiError) && (e instanceof TypeError || (typeof navigator !== 'undefined' && navigator.onLine === false));
}

let refreshingOutcome: Promise<RefreshOutcome> | null = null;

/**
 * Gets a new access token. On the web the refresh token is an httpOnly cookie the browser sends by itself.
 * On phones it comes from secure storage. 'offline' means we could not tell, so nothing is forgotten.
 */
export function refreshOutcome(): Promise<RefreshOutcome> {
  if (refreshingOutcome) return refreshingOutcome;
  refreshingOutcome = (async (): Promise<RefreshOutcome> => {
    try {
      let body: unknown;
      if (!isWeb) {
        const refreshToken = await storage.get(KEYS.refresh);
        if (!refreshToken) return 'denied';
        body = { refreshToken };
      }
      const res = await send('/auth/refresh', { method: 'POST', body, auth: false });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          if (!isWeb) await storage.remove(KEYS.refresh);
          setAccessToken(null);
          return 'denied';
        }
        return 'offline'; // server busy or down: keep the sign-in and try again later
      }
      const data = await res.json();
      setAccessToken(data.accessToken);
      if (!isWeb) await storage.set(KEYS.refresh, data.refreshToken);
      return 'ok';
    } catch {
      return 'offline';
    } finally {
      refreshingOutcome = null;
    }
  })();
  return refreshingOutcome;
}

/** Trades the refresh token for a new pair. Returns false if the user must sign in again. */
export async function refreshSession(): Promise<boolean> {
  return (await refreshOutcome()) === 'ok';
}

export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  let res = await send(path, options);
  if (res.status === 401 && options.auth !== false && (await refreshSession())) {
    res = await send(path, options);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Something went wrong', data?.code);
  return data as T;
}
