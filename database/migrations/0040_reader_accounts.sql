-- Public reader accounts stay separate from administrator identities and sessions.

CREATE TABLE reader_users (
  id             bigserial PRIMARY KEY,
  email          text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash  text NOT NULL,
  display_name   text,
  city           text,
  industry       text,
  position       text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  last_login_at  timestamptz
);

CREATE TABLE reader_sessions (
  id_hash      text PRIMARY KEY,
  reader_id    bigint NOT NULL REFERENCES reader_users (id) ON DELETE CASCADE,
  csrf_token   text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  user_agent   text
);

CREATE INDEX reader_sessions_expiry_idx ON reader_sessions (expires_at);

CREATE TABLE reader_interests (
  reader_id   bigint NOT NULL REFERENCES reader_users (id) ON DELETE CASCADE,
  category    text NOT NULL CHECK (category IN (
    'industry_economy', 'vehicle_news', 'smart_driving_cabin',
    'powertrain_chassis', 'digital_it', 'ai'
  )),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reader_id, category)
);

CREATE TABLE reader_bookmarks (
  reader_id   bigint NOT NULL REFERENCES reader_users (id) ON DELETE CASCADE,
  article_id  text NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reader_id, article_id)
);

CREATE INDEX reader_bookmarks_recent_idx ON reader_bookmarks (reader_id, created_at DESC);

CREATE TABLE newsletter_subscribers (
  id              bigserial PRIMARY KEY,
  email           text NOT NULL UNIQUE CHECK (email = lower(email)),
  reader_id       bigint REFERENCES reader_users (id) ON DELETE SET NULL,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'unsubscribed')),
  beehiiv_id      text,
  manage_hash     text NOT NULL,
  subscribed_at   timestamptz NOT NULL DEFAULT now(),
  unsubscribed_at timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX newsletter_subscribers_active_idx ON newsletter_subscribers (created_at DESC) WHERE status = 'active';
