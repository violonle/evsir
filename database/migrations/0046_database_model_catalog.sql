-- Runtime-managed OpenAI-compatible providers and models. Credentials are encrypted by the API.
CREATE TABLE model_providers (
  id                  text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  name                text NOT NULL UNIQUE,
  service             text NOT NULL UNIQUE CHECK (service ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  api_base_url        text NOT NULL DEFAULT '',
  api_key_ciphertext  text,
  api_key_iv          text,
  api_key_tag         text,
  api_key_hint        text,
  is_active           boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  created_by          text NOT NULL,
  updated_by          text NOT NULL,
  CHECK (
    (api_key_ciphertext IS NULL AND api_key_iv IS NULL AND api_key_tag IS NULL AND api_key_hint IS NULL)
    OR (api_key_ciphertext IS NOT NULL AND api_key_iv IS NOT NULL AND api_key_tag IS NOT NULL AND api_key_hint IS NOT NULL)
  )
);

CREATE TABLE model_catalog (
  id                  text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  provider_id         text NOT NULL REFERENCES model_providers (id) ON DELETE RESTRICT,
  name                text NOT NULL,
  model_id            text NOT NULL,
  context_window      integer NOT NULL DEFAULT 128000 CHECK (context_window BETWEEN 512 AND 2000000),
  input_per_mtok      numeric(14, 6),
  output_per_mtok     numeric(14, 6),
  currency            text NOT NULL DEFAULT 'CNY' CHECK (currency IN ('CNY', 'USD')),
  max_token_bonus     integer NOT NULL DEFAULT 0 CHECK (max_token_bonus BETWEEN 0 AND 32000),
  vision              boolean NOT NULL DEFAULT false,
  json_mode           boolean NOT NULL DEFAULT true,
  extra               jsonb NOT NULL DEFAULT '{}',
  is_active           boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  created_by          text NOT NULL,
  updated_by          text NOT NULL
);

CREATE INDEX model_catalog_provider_active_idx ON model_catalog (provider_id, is_active);

-- One-time catalog seed for the model IDs that were previously compiled into providers/llm.ts.
-- Credentials and deployment-specific endpoints are intentionally not seeded here.
INSERT INTO model_providers (id, name, service, api_base_url, created_by, updated_by) VALUES
  ('default', '默认兼容接口', 'llm', '', 'migration', 'migration'),
  ('zhipu', '智谱', 'zhipu', 'https://open.bigmodel.cn/api/paas/v4', 'migration', 'migration'),
  ('deepseek', 'DeepSeek', 'deepseek', 'https://api.deepseek.com/v1', 'migration', 'migration'),
  ('dashscope', '阿里云百炼', 'dashscope', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'migration', 'migration'),
  ('mimo', '小米 MiMo', 'mimo', 'https://api.xiaomimimo.com/v1', 'migration', 'migration');

INSERT INTO model_catalog (id, provider_id, name, model_id, context_window, vision, json_mode, extra, max_token_bonus, created_by, updated_by) VALUES
  ('default', 'default', '默认模型', '', 128000, false, true, '{}', 0, 'migration', 'migration'),
  ('glm-5.3-flash', 'zhipu', 'GLM 5.3 Flash', 'glm-5.3-flash', 128000, false, true, '{"thinking":{"type":"enabled"},"reasoning_effort":"low"}', 0, 'migration', 'migration'),
  ('glm-5.3-flash-selection', 'zhipu', 'GLM 5.3 Flash · 精选评分', 'glm-5.3-flash', 128000, false, true, '{"thinking":{"type":"enabled","clear_thinking":false},"reasoning_effort":"high","top_p":0.95}', 0, 'migration', 'migration'),
  ('deepseek-flash', 'deepseek', 'DeepSeek Flash', 'deepseek-flash', 128000, false, true, '{"thinking":{"type":"disabled"}}', 0, 'migration', 'migration'),
  ('deepseek-flash-think', 'deepseek', 'DeepSeek Flash · 推理', 'deepseek-flash', 128000, false, true, '{}', 4000, 'migration', 'migration'),
  ('qwen3.7-flash', 'dashscope', 'Qwen 3.7 Flash', 'qwen3.7-flash', 128000, false, true, '{"enable_thinking":false}', 0, 'migration', 'migration'),
  ('qwen3.8-flash', 'dashscope', 'Qwen 3.8 Flash', 'qwen3.8-flash', 128000, false, true, '{"enable_thinking":false}', 0, 'migration', 'migration'),
  ('qwen3-vl-flash', 'dashscope', 'Qwen 3 VL Flash', 'qwen3-vl-flash', 128000, true, false, '{"enable_thinking":false}', 0, 'migration', 'migration'),
  ('mimo-v2.6-flash', 'mimo', 'MiMo V2.6 Flash', 'mimo-v2.6-flash', 128000, false, true, '{"thinking":{"type":"disabled"}}', 0, 'migration', 'migration');
