ALTER TABLE membership_payment_config
  ADD COLUMN IF NOT EXISTS paddle_environment text NOT NULL DEFAULT 'sandbox'
    CHECK (paddle_environment IN ('sandbox', 'production')),
  ADD COLUMN IF NOT EXISTS paddle_client_token text;
