CREATE TABLE enterprise_watchlist_items (
  id         bigserial PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES enterprise_users (id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('entity', 'topic', 'keyword')),
  term       text NOT NULL CHECK (length(term) BETWEEN 2 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, term)
);

CREATE INDEX enterprise_watchlist_recent_idx ON enterprise_watchlist_items (user_id, created_at DESC);
