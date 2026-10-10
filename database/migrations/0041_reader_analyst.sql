CREATE TABLE reader_analyst_queries (
  id          bigserial PRIMARY KEY,
  reader_id   bigint NOT NULL REFERENCES reader_users (id) ON DELETE CASCADE,
  query       text NOT NULL,
  answer      text NOT NULL,
  citations   jsonb NOT NULL,
  receipt_id  bigint REFERENCES receipts (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX reader_analyst_queries_recent_idx ON reader_analyst_queries (reader_id, created_at DESC);
