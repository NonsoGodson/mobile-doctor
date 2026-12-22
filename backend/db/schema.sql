create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- Proof of consent (GDPR / NDPR): what was accepted, which version, when.
create table if not exists consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type text not null check (type in ('terms','privacy','health_data')),
  version text not null,
  accepted_at timestamptz not null default now()
);

-- Only a SHA-256 hash of each refresh token is stored.
create table if not exists refresh_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists refresh_tokens_user_idx on refresh_tokens(user_id);

-- Used from Stage 3 onward (manual, camera and wearable readings).
create table if not exists vitals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type text not null,            -- heart_rate, hrv, bp, glucose, temperature, weight, spo2 ...
  data_enc bytea not null,       -- AES-256-GCM of {value, value2, context, note}
  key_version int not null default 1,
  unit text not null,
  source text not null check (source in ('manual','camera','healthkit','health_connect','device')),
  measured_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists vitals_user_type_time_idx on vitals(user_id, type, measured_at desc);

-- Stage 2: email verification and password reset
alter table users add column if not exists email_verified_at timestamptz;

-- One-time 6-digit codes. Only an HMAC of the code is stored.
create table if not exists email_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  purpose text not null check (purpose in ('verify','reset')),
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists email_codes_lookup_idx on email_codes(user_id, purpose, created_at desc);

-- Stage 3: vitals values are encrypted at rest. The old plaintext columns were never written to.
alter table vitals drop column if exists value;
alter table vitals drop column if exists value2;
alter table vitals add column if not exists data_enc bytea;
alter table vitals add column if not exists key_version int not null default 1;

-- Stage 4: per-user settings (custom normal ranges, emergency number), encrypted like readings.
create table if not exists user_settings (
  user_id uuid primary key references users(id) on delete cascade,
  data_enc bytea not null,
  updated_at timestamptz not null default now()
);

-- Stage 6: readings imported from Apple Health / Health Connect carry the source app's id,
-- so a repeat sync updates the same reading instead of adding a duplicate.
alter table vitals add column if not exists external_id text;
create unique index if not exists vitals_external_idx on vitals(user_id, external_id) where external_id is not null;

-- Stage 8: subscriptions. One row per payment provider, and access lasts until the latest end date.
create table if not exists subscriptions (
  user_id uuid not null references users(id) on delete cascade,
  source text not null check (source in ('revenuecat','paystack','manual')),
  status text not null check (status in ('active','canceled','grace','expired')),
  period_end timestamptz,
  store text,
  product_id text,
  external_ref text,
  last_event_ms bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, source)
);

-- Payment events already handled, so a repeated webhook can never extend access twice. Holds no health data.
create table if not exists billing_events (
  provider text not null,
  event_key text not null,
  user_id uuid references users(id) on delete set null,
  received_at timestamptz not null default now(),
  primary key (provider, event_key)
);

-- Web payments use Paystack only: make sure the rule on older databases says so.
alter table subscriptions drop constraint if exists subscriptions_source_check;
alter table subscriptions add constraint subscriptions_source_check check (source in ('revenuecat','paystack','manual'));

-- Rewarded videos. Google tells our server a video was really watched; each row is one earned perk.
-- camera_save: one extra saved camera heart check. trend_day: 24 hours of 30 and 90 day charts. Holds no health data.
create table if not exists ad_rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('camera_save','trend_day')),
  granted_at timestamptz not null default now(),
  used_at timestamptz
);
create index if not exists ad_rewards_user_idx on ad_rewards(user_id, kind, granted_at desc);
