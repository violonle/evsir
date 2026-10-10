CREATE TABLE reader_watchlist_items (
  id          bigserial PRIMARY KEY,
  reader_id   bigint NOT NULL REFERENCES reader_users (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('entity', 'topic', 'keyword')),
  term        text NOT NULL CHECK (length(term) BETWEEN 2 AND 80),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reader_id, kind, term)
);

CREATE INDEX reader_watchlist_recent_idx ON reader_watchlist_items (reader_id, created_at DESC);
