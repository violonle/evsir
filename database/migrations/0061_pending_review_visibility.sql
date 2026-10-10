-- Pending-review content is not automatically public. Keep an explicit manual publish or featured override.
UPDATE publications p
SET eligible = false
FROM analyses a
LEFT JOIN editorial_overrides eo ON eo.article_id = a.article_id
WHERE p.article_id = a.article_id
  AND a.id = (
    SELECT latest.id FROM analyses latest
    WHERE latest.article_id = a.article_id
    ORDER BY latest.input_revision DESC, latest.id DESC LIMIT 1
  )
  AND coalesce(eo.fields->>'publishStatus', a.publish_status) = 'pending_review'
  AND eo.fields->>'selected' IS DISTINCT FROM 'true'
  AND p.eligible;
