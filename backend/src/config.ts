import 'dotenv/config';

function required(key: string): string {
  const v = process.env[key];
  if (!v) throw new Error(`Missing environment variable ${key}`);
  return v;
}

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');

const dataKey = Buffer.from(required('DATA_ENCRYPTION_KEY'), 'base64');
if (dataKey.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 random bytes, base64-encoded');

const isProd = process.env.NODE_ENV === 'production';
if (isProd && !process.env.SMTP_HOST) throw new Error('SMTP_HOST is required in production');

const sameSite = (process.env.COOKIE_SAMESITE ?? 'lax').toLowerCase();
if (sameSite !== 'lax' && sameSite !== 'strict' && sameSite !== 'none') {
  throw new Error('COOKIE_SAMESITE must be lax, strict or none');
}

export const config = {
  // Cookie for the web app's refresh token. 'none' (needed only if the web app and API are on different sites)
  // forces Secure, and many browsers block such cross-site cookies. Prefer serving both under one domain.
  cookieSameSite: sameSite as 'lax' | 'strict' | 'none',
  cookieSecure: isProd || sameSite === 'none',
  cookiePath: process.env.COOKIE_PATH ?? '/auth',
  isProd,
  billing: {
    rcWebhookAuth: process.env.REVENUECAT_WEBHOOK_AUTH ?? '',
    // Sandbox purchases are free. They only count outside production, or when you switch this on to test.
    allowSandbox: process.env.BILLING_ALLOW_SANDBOX === 'true' || !isProd,
    paystackSecret: process.env.PAYSTACK_SECRET_KEY ?? '',
    planMonthly: process.env.PAYSTACK_PLAN_MONTHLY ?? '',
    planYearly: process.env.PAYSTACK_PLAN_YEARLY ?? '',
    webAppUrl: process.env.WEB_APP_URL ?? '',
  },
  dataKey,
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? 'Mobile Doctor <no-reply@localhost>',
  },
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret,
  accessTtlSeconds: 15 * 60,
  refreshTtlDays: 30,
  corsOrigins: (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
};
