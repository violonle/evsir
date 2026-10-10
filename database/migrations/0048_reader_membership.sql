ALTER TABLE reader_users
  ADD COLUMN paddle_customer_id text;

CREATE UNIQUE INDEX reader_users_paddle_customer_id_idx
  ON reader_users (paddle_customer_id)
  WHERE paddle_customer_id IS NOT NULL;

CREATE TABLE reader_manual_memberships (
  id bigserial PRIMARY KEY,
  reader_id bigint NOT NULL REFERENCES reader_users (id) ON DELETE CASCADE,
  plan text NOT NULL DEFAULT 'premium' CHECK (plan = 'premium'),
  reason text NOT NULL,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at IS NULL OR expires_at > starts_at)
);

CREATE INDEX reader_manual_memberships_current_idx
  ON reader_manual_memberships (reader_id, starts_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE reader_subscriptions (
  id bigserial PRIMARY KEY,
  reader_id bigint NOT NULL REFERENCES reader_users (id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider = 'paddle'),
  provider_subscription_id text NOT NULL UNIQUE,
  paddle_customer_id text,
  provider_price_id text NOT NULL,
  plan text NOT NULL CHECK (plan = 'premium'),
  billing_interval text NOT NULL CHECK (billing_interval IN ('month', 'year')),
  status text NOT NULL CHECK (status IN ('active', 'trialing', 'past_due', 'paused', 'canceled', 'unpaid', 'incomplete')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  canceled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX reader_subscriptions_reader_recent_idx
  ON reader_subscriptions (reader_id, created_at DESC);
CREATE INDEX reader_subscriptions_entitlement_idx
  ON reader_subscriptions (reader_id, status, current_period_end);
CREATE INDEX reader_subscriptions_customer_idx
  ON reader_subscriptions (paddle_customer_id)
  WHERE paddle_customer_id IS NOT NULL;

CREATE TABLE membership_payment_config (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT false,
  paddle_environment text NOT NULL DEFAULT 'sandbox' CHECK (paddle_environment IN ('sandbox', 'production')),
  paddle_api_key_ciphertext text,
  paddle_api_key_iv text,
  paddle_api_key_tag text,
  paddle_api_key_hint text,
  paddle_client_token text,
  paddle_webhook_secret_ciphertext text,
  paddle_webhook_secret_iv text,
  paddle_webhook_secret_tag text,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((paddle_api_key_ciphertext IS NULL) = (paddle_api_key_iv IS NULL)),
  CHECK ((paddle_api_key_ciphertext IS NULL) = (paddle_api_key_tag IS NULL)),
  CHECK ((paddle_webhook_secret_ciphertext IS NULL) = (paddle_webhook_secret_iv IS NULL)),
  CHECK ((paddle_webhook_secret_ciphertext IS NULL) = (paddle_webhook_secret_tag IS NULL))
);

CREATE TABLE membership_prices (
  id bigserial PRIMARY KEY,
  plan text NOT NULL DEFAULT 'premium' CHECK (plan = 'premium'),
  billing_interval text NOT NULL CHECK (billing_interval IN ('month', 'year')),
  provider_price_id text NOT NULL UNIQUE,
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL DEFAULT 'CNY' CHECK (currency ~ '^[A-Z]{3}$'),
  active boolean NOT NULL DEFAULT true,
  created_by text NOT NULL,
  updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan, billing_interval)
);

CREATE TABLE membership_webhook_events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
