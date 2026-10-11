-- 0070_enterprise_auth.sql: B端独立账号体系（与 C 端 reader 完全隔离，支持独立交付）
CREATE TABLE enterprise_users (
  id            bigserial PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name  text,
  plan          text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'premium', 'diamond')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX enterprise_users_email_idx ON enterprise_users (email);

CREATE TABLE enterprise_sessions (
  id_hash     text PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES enterprise_users (id) ON DELETE CASCADE,
  csrf_token  text NOT NULL,
  expires_at  timestamptz NOT NULL,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX enterprise_sessions_user_idx ON enterprise_sessions (user_id);

-- 组织成员改挂企业用户（B端独立交付，不再依赖 reader_users）
ALTER TABLE organization_members DROP CONSTRAINT IF EXISTS organization_members_reader_id_fkey;
ALTER TABLE organization_members RENAME COLUMN reader_id TO user_id;
ALTER TABLE organization_members
  ADD CONSTRAINT organization_members_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES enterprise_users (id) ON DELETE CASCADE;
ALTER TABLE organization_members DROP CONSTRAINT IF EXISTS organization_members_pkey;
ALTER TABLE organization_members ADD PRIMARY KEY (org_id, user_id);
DROP INDEX IF EXISTS organization_members_reader_idx;
CREATE INDEX organization_members_user_idx ON organization_members (user_id);
