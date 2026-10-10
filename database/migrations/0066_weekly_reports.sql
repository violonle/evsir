-- 0066_weekly_reports.sql: B端周报（独立报道）
-- 支持运营后台手动管理发布 + 自动采集；发布时可选关联实体，也可不关联。

CREATE TABLE weekly_reports (
  id            bigserial PRIMARY KEY,
  title         text NOT NULL,
  summary       text,
  body          text,
  cover_url     text,
  entity_ids    text[] NOT NULL DEFAULT '{}',
  source        text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'auto')),
  period_label  text,
  period_start  date,
  period_end    date,
  tier_required text NOT NULL DEFAULT 'premium' CHECK (tier_required IN ('free', 'premium', 'diamond')),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at  timestamptz,
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX weekly_reports_published_idx ON weekly_reports (status, published_at DESC)
  WHERE status = 'published';
CREATE INDEX weekly_reports_period_idx ON weekly_reports (period_start DESC);
