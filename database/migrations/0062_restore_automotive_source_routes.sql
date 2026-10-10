-- Keep the same automotive publishers, replacing removed RSSHub routes with their current first-party pages.
UPDATE sources
SET kind = 'web_list',
    config = (config - 'feedUrl') || jsonb_build_object(
      'url', 'https://www.autohome.com.cn/News/',
      'itemSelector', 'li',
      'linkSelector', 'a[href*="/news/"]',
      'titleSelector', 'h2, h3',
      'publishedAtSelector', '.article-bar .fn-left',
      'publishedAtRegex', $$href=["'](?:https?:)?//www\.autohome\.com\.cn/news/(\d{6})/$$,
      'allowUrlPrefixes', jsonb_build_array('https://www.autohome.com.cn/news/20'),
      'sortByPublishedAt', true
    ),
    health = 'unknown', fail_count = 0, last_error = NULL, next_fetch_at = now(), updated_at = now()
WHERE id = 'evsir-source-003'
  AND kind = 'rss'
  AND config->>'feedUrl' ~ '^https?://[^/]+/autohome/news$';

UPDATE sources
SET kind = 'web_list',
    config = (config - 'feedUrl') || jsonb_build_object(
      'url', 'https://www.d1ev.com/news',
      'itemSelector', '.article--wraped',
      'linkSelector', '.article--content a[href*="/news/"]',
      'titleSelector', '.article_p a',
      'publishedAtSelector', '.article--time time',
      'allowUrlPrefixes', jsonb_build_array('https://www.d1ev.com/news/')
    ),
    health = 'unknown', fail_count = 0, last_error = NULL, next_fetch_at = now(), updated_at = now()
WHERE id = 'evsir-source-005'
  AND kind = 'rss'
  AND config->>'feedUrl' ~ '^https?://[^/]+/d1ev/news$';

UPDATE sources
SET config = jsonb_set(config, '{feedUrl}', to_jsonb('https://autonews.gasgoo.com/api/rss?ClassId=2'::text)),
    health = 'unknown', fail_count = 0, last_error = NULL, next_fetch_at = now(), updated_at = now()
WHERE id = 'evsir-source-006'
  AND kind = 'rss'
  AND config->>'feedUrl' ~ '^https?://[^/]+/gasgoo$';
