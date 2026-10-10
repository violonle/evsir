-- 0064_enterprise.sql: B2B 企业组织模型、席位、API Key
-- 定稿决策（2026-10-11）：
--   个人三档 free/premium/diamond；企业组织（分公司/席位/角色）；
--   企业默认 5 席位；成员数据权限由企业管理员设置，默认 premium；
--   钻石/企业可使用 API Key（含 MCP 接入）。

-- 1) 会员方案扩展 diamond
ALTER TABLE membership_plan_settings DROP CONSTRAINT membership_plan_settings_plan_check;
ALTER TABLE membership_plan_settings
  ADD CONSTRAINT membership_plan_settings_plan_check CHECK (plan IN ('free', 'premium', 'diamond'));

INSERT INTO membership_plan_settings
  (plan, display_name, description, benefits, watchlist_limit, analyst_enabled, updated_by)
VALUES
  ('diamond', '钻石会员', '个人版企业级服务：API 访问、数据导出、MCP 接入。',
   '["高级会员全部功能", "API 访问", "数据导出（CSV/Excel）", "MCP 数据接入", "AI 分析师高配额", "专属研报"]'::jsonb,
   100, true, 'system')
ON CONFLICT (plan) DO NOTHING;

-- 2) 企业
CREATE TABLE organizations (
  id            bigserial PRIMARY KEY,
  name          text NOT NULL,
  industry      text,
  contact_name  text,
  contact_email text,
  billing_info  text,
  seat_limit    integer NOT NULL DEFAULT 5 CHECK (seat_limit > 0),
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- 3) 分公司（可选）
CREATE TABLE organization_branches (
  id          bigserial PRIMARY KEY,
  org_id      bigint NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX organization_branches_org_idx ON organization_branches (org_id);

-- 4) 企业成员：角色 + 数据权限（管理员可设置，默认 premium = 高级会员）
CREATE TABLE organization_members (
  org_id      bigint NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  reader_id   bigint NOT NULL REFERENCES reader_users (id) ON DELETE CASCADE,
  branch_id   bigint REFERENCES organization_branches (id) ON DELETE SET NULL,
  role        text NOT NULL DEFAULT 'member'
              CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  data_tier   text NOT NULL DEFAULT 'premium'
              CHECK (data_tier IN ('free', 'premium', 'diamond')),
  invited_at  timestamptz NOT NULL DEFAULT now(),
  joined_at   timestamptz,
  PRIMARY KEY (org_id, reader_id)
);
CREATE INDEX organization_members_reader_idx ON organization_members (reader_id);

-- 5) API Key：钻石个人 / 企业（含 MCP 接入鉴权）
CREATE TABLE api_keys (
  id            bigserial PRIMARY KEY,
  owner_kind    text NOT NULL CHECK (owner_kind IN ('reader', 'organization')),
  owner_id      bigint NOT NULL,
  name          text NOT NULL,
  key_prefix    text NOT NULL,
  key_hash      text NOT NULL UNIQUE,
  scopes        text[] NOT NULL DEFAULT '{}',
  rate_limit    integer NOT NULL DEFAULT 60,
  expires_at    timestamptz,
  revoked_at    timestamptz,
  last_used_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX api_keys_owner_idx ON api_keys (owner_kind, owner_id);
