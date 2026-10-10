-- 0065_financials_experts.sql: 财报分析 + 专家解读内容模块
-- 财报关联实体图谱的 entities（公司），专家解读为独立内容类型，均带 tier_required 做等级过滤。

-- 上市公司财报（期间报告）
CREATE TABLE financial_reports (
  id            bigserial PRIMARY KEY,
  entity_id     text NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
  period        text NOT NULL CHECK (period ~ '^[0-9]{4}(Q[1-4]|A)$'),
  period_start  date,
  period_end    date,
  report_type   text NOT NULL CHECK (report_type IN ('quarterly', 'annual')),
  currency      text NOT NULL DEFAULT 'CNY',
  source_url    text,
  filed_at      timestamptz,
  summary       text,
  tier_required text NOT NULL DEFAULT 'premium' CHECK (tier_required IN ('free', 'premium', 'diamond')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_id, period)
);
CREATE INDEX financial_reports_entity_idx ON financial_reports (entity_id, period DESC);

-- 财报关键指标（行式存储，新增指标无需改表结构）
CREATE TABLE financial_metrics (
  id            bigserial PRIMARY KEY,
  report_id     bigint NOT NULL REFERENCES financial_reports (id) ON DELETE CASCADE,
  metric_key    text NOT NULL,
  metric_value  numeric,
  unit          text,
  display_order integer NOT NULL DEFAULT 0,
  UNIQUE (report_id, metric_key)
);
CREATE INDEX financial_metrics_report_idx ON financial_metrics (report_id, display_order);

-- 专家
CREATE TABLE experts (
  id             bigserial PRIMARY KEY,
  name           text NOT NULL,
  title          text,
  affiliation    text,
  bio            text,
  avatar_url     text,
  expertise_tags text[] NOT NULL DEFAULT '{}',
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- 专家解读文章
CREATE TABLE expert_articles (
  id            bigserial PRIMARY KEY,
  expert_id     bigint NOT NULL REFERENCES experts (id) ON DELETE CASCADE,
  title         text NOT NULL,
  summary       text,
  body          text,
  entity_ids    text[] NOT NULL DEFAULT '{}',
  published_at  timestamptz,
  tier_required text NOT NULL DEFAULT 'premium' CHECK (tier_required IN ('free', 'premium', 'diamond')),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expert_articles_expert_idx ON expert_articles (expert_id, published_at DESC);
CREATE INDEX expert_articles_published_idx ON expert_articles (status, published_at DESC)
  WHERE status = 'published';
