-- Existing monitored Weibo accounts predate the social-media channel. Preserve all other tags.
UPDATE sources
SET tags = array_append(tags, '社交媒体')
WHERE id IN (
  'weibo-2133500025', 'weibo-5711397084', 'weibo-7286408656', 'weibo-7845383010',
  'weibo-2068602773', 'weibo-5271269026', 'weibo-1656772937', 'weibo-1031732132',
  'weibo-7790819532', 'weibo-5725839819', 'weibo-2135129011', 'weibo-1679013335',
  'weibo-2455476364', 'weibo-1243861097'
)
AND NOT tags @> ARRAY['社交媒体']::text[];
