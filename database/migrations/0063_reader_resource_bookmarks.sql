CREATE TABLE reader_resource_bookmarks (
  reader_id     bigint NOT NULL REFERENCES reader_users (id) ON DELETE CASCADE,
  resource_kind text NOT NULL CHECK (resource_kind IN ('story', 'daily')),
  resource_id   text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reader_id, resource_kind, resource_id)
);

CREATE INDEX reader_resource_bookmarks_recent_idx
  ON reader_resource_bookmarks (reader_id, created_at DESC);
