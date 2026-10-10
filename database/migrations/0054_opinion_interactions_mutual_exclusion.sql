-- Keep at most one active reaction per reader and opinion. When multiple old reactions exist,
-- preserve the latest action and reconcile the counters before adding the stricter constraint.
WITH ranked AS MATERIALIZED (
  SELECT id, opinion_id, action,
         row_number() OVER (PARTITION BY opinion_id, user_key ORDER BY created_at DESC, id DESC) AS position
  FROM article_opinion_interactions
), removed AS (
  DELETE FROM article_opinion_interactions i
  USING ranked r
  WHERE i.id = r.id AND r.position > 1
  RETURNING i.opinion_id, i.action
), removed_counts AS (
  SELECT opinion_id,
         count(*) FILTER (WHERE action = 'agree')::integer AS agrees,
         count(*) FILTER (WHERE action = 'insight')::integer AS insights
  FROM removed
  GROUP BY opinion_id
)
UPDATE article_opinions o
SET agree_count = greatest(0, o.agree_count - r.agrees),
    insight_count = greatest(0, o.insight_count - r.insights)
FROM removed_counts r
WHERE o.id = r.opinion_id;

ALTER TABLE article_opinion_interactions
  DROP CONSTRAINT article_opinion_interactions_opinion_id_user_key_action_key;

ALTER TABLE article_opinion_interactions
  ADD CONSTRAINT article_opinion_interactions_one_reaction_per_reader
  UNIQUE (opinion_id, user_key);
