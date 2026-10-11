-- 0067_financial_sources.sql: 财报中心重构 + 专家解读来源标识
-- 财报：①品牌周报原文抓取 ②机构解读抓取 ③AI自有解读
-- 专家解读：区分抓取(crawl)与运营上传(upload)

-- 专家文章来源标识
ALTER TABLE expert_articles ADD COLUMN source_type text NOT NULL DEFAULT 'crawl'
  CHECK (source_type IN ('crawl', 'upload'));
ALTER TABLE expert_articles ADD COLUMN source_name text;

-- 财报相关原文：品牌周报 / 机构解读文章
CREATE TABLE financial_articles (
  id            bigserial PRIMARY KEY,
  entity_id     text NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('brand_weekly', 'institution')),
  title         text NOT NULL,
  url           text,
  summary       text,
  source_name   text,
  published_at  timestamptz,
  tier_required text NOT NULL DEFAULT 'premium' CHECK (tier_required IN ('free', 'premium', 'diamond')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX financial_articles_entity_idx ON financial_articles (entity_id, kind, published_at DESC);

-- AI 自有解读（图表配置 + 文字）
CREATE TABLE financial_analyses (
  id            bigserial PRIMARY KEY,
  entity_id     text NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
  period        text NOT NULL CHECK (period ~ '^[0-9]{4}(Q[1-4]|A)$'),
  title         text NOT NULL,
  body          text,
  chart_specs   jsonb NOT NULL DEFAULT '[]',
  tier_required text NOT NULL DEFAULT 'premium' CHECK (tier_required IN ('free', 'premium', 'diamond')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_id, period)
);
