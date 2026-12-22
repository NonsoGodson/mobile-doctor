import type { CookieOptions, NextFunction, Request, Response } from 'express';

// Browsers keep the refresh token in an httpOnly cookie that scripts (and so injected scripts) cannot read.
// Native apps send and receive it in the JSON body, as before.
export const REFRESH_COOKIE = 'md_refresh';

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    if (!name) continue;
    const raw = part.slice(i + 1).trim();
    try {
      out[name] = decodeURIComponent(raw);
    } catch {
      out[name] = raw;
    }
  }
  return out;
}

/** The web app marks its requests with this header. A custom header also forces a CORS preflight. */
export const isWebClient = (req: Pick<Request, 'headers'>) => req.headers['x-client'] === 'web';

/** Exact match against the allow-list, with no wildcards. Browsers always send Origin on POST requests. */
export function originAllowed(origin: string | undefined, allowed: string[]): boolean {
  return !!origin && allowed.includes(origin);
}

export function cookieOptions(o: { secure: boolean; sameSite: 'lax' | 'strict' | 'none'; path: string; days: number }): CookieOptions {
  return { httpOnly: true, secure: o.secure, sameSite: o.sameSite, path: o.path, maxAge: o.days * 86_400_000 };
}

/**
 * CSRF defence for cookie sessions, on top of SameSite: a request that claims to be from the web app must come from
 * an allowed origin. Without this, another site could try to make a signed-in browser call /auth/refresh.
 */
export function webGuard(allowed: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (isWebClient(req) && !originAllowed(req.headers.origin, allowed)) {
      return res.status(403).json({ error: 'This website is not allowed to use the app' });
    }
    next();
  };
}
