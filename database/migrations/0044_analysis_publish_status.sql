ALTER TABLE analyses
  ADD COLUMN publish_status text NOT NULL DEFAULT 'pending_review'
  CHECK (publish_status IN ('published', 'pending_review', 'draft'));

UPDATE analyses
SET publish_status = CASE
  WHEN relevance = 'block' OR score < 40 THEN 'draft'
  WHEN score >= 60 THEN 'published'
  ELSE 'pending_review'
END;

UPDATE publications p
SET eligible = false
WHERE EXISTS (
  SELECT 1
  FROM analyses a
  WHERE a.article_id = p.article_id
    AND a.id = (
      SELECT latest.id FROM analyses latest
      WHERE latest.article_id = p.article_id
      ORDER BY latest.input_revision DESC, latest.id DESC LIMIT 1
    )
    AND a.publish_status = 'draft'
);
