ALTER TABLE publications
  ADD COLUMN headline_at timestamptz;

CREATE INDEX publications_headline_at_idx
  ON publications (headline_at DESC)
  WHERE headline_at IS NOT NULL;
