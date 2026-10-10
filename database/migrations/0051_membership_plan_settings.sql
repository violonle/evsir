CREATE TABLE membership_plan_settings (
  plan text PRIMARY KEY CHECK (plan IN ('free', 'premium')),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 40),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 240),
  benefits jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(benefits) = 'array'),
  watchlist_limit integer CHECK (watchlist_limit IS NULL OR watchlist_limit >= 0),
  analyst_enabled boolean NOT NULL DEFAULT false,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO membership_plan_settings (
  plan, display_name, description, benefits, watchlist_limit, analyst_enabled, updated_by
) VALUES
  ('free', '免费', '适合日常浏览汽车行业情报。',
    '["浏览公开汽车情报与行业趋势", "收藏文章", "订阅邮件简报"]'::jsonb,
    20, false, 'system'),
  ('premium', '高级会员', '汽车情报工作流',
    '["免费方案全部功能", "会员权益由支付回执自动同步"]'::jsonb,
    NULL, true, 'system');
