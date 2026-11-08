-- The default free plan includes signals, while topic trends require premium.
UPDATE membership_plan_settings
SET benefits = (
  SELECT jsonb_agg(CASE WHEN item = '浏览公开汽车情报与行业趋势' THEN '浏览公开汽车情报与热门信号' ELSE item END ORDER BY ordinal)
  FROM jsonb_array_elements_text(benefits) WITH ORDINALITY AS entries(item, ordinal)
), updated_by = 'system', updated_at = now()
WHERE plan = 'free' AND benefits ? '浏览公开汽车情报与行业趋势';
