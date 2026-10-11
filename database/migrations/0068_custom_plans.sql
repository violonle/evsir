-- 0068_custom_plans.sql: B端定制方案（最核心功能）
-- 用户定制专属信息 follow 方案：标题、关键字、信源（可选）、更新周期、心愿单

CREATE TABLE custom_plans (
  id            bigserial PRIMARY KEY,
  reader_id     bigint,
  org_id        bigint REFERENCES organizations (id) ON DELETE CASCADE,
  title         text NOT NULL,
  keywords      text[] NOT NULL DEFAULT '{}',
  sources       text[] NOT NULL DEFAULT '{}',
  update_cycle  text NOT NULL DEFAULT 'daily' CHECK (update_cycle IN ('realtime', 'daily', 'weekly')),
  wishlist      text,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX custom_plans_reader_idx ON custom_plans (reader_id) WHERE status = 'active';
CREATE INDEX custom_plans_org_idx ON custom_plans (org_id) WHERE status = 'active';
