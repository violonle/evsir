-- Checkout credentials are all encrypted at rest by the application using AES-256-GCM.
-- Refuse to silently discard a plaintext token from an older local configuration.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM membership_payment_config WHERE paddle_client_token IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Paddle Client-side Token is still stored in plaintext; clear or securely re-enter it before applying migration 0052.';
  END IF;
END $$;

ALTER TABLE membership_payment_config
  DROP COLUMN paddle_client_token,
  ADD COLUMN paddle_client_token_ciphertext text,
  ADD COLUMN paddle_client_token_iv text,
  ADD COLUMN paddle_client_token_tag text,
  ADD COLUMN paddle_client_token_hint text,
  ADD CONSTRAINT membership_payment_config_client_token_iv_check
    CHECK ((paddle_client_token_ciphertext IS NULL) = (paddle_client_token_iv IS NULL)),
  ADD CONSTRAINT membership_payment_config_client_token_tag_check
    CHECK ((paddle_client_token_ciphertext IS NULL) = (paddle_client_token_tag IS NULL));
