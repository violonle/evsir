import { sql } from "../db.ts";
import { decryptModelKey } from "./model-vault.ts";

export interface RuntimeModelSpec {
  key: string;
  providerId: string;
  providerName: string;
  service: string;
  model: string;
  baseUrl: string;
  apiKey: string | null;
  contextWindow: number;
  inputPerMtok: number | null;
  outputPerMtok: number | null;
  currency: "CNY" | "USD";
  maxTokenBonus: number;
  vision: boolean;
  jsonMode: boolean;
  extra: Record<string, unknown>;
  configured: boolean;
}

interface ModelRow {
  id: string;
  provider_id: string;
  provider_name: string;
  service: string;
  model_id: string;
  api_base_url: string;
  api_key_ciphertext: string | null;
  api_key_iv: string | null;
  api_key_tag: string | null;
  context_window: number;
  input_per_mtok: string | null;
  output_per_mtok: string | null;
  currency: "CNY" | "USD";
  max_token_bonus: number;
  vision: boolean;
  json_mode: boolean;
  extra: Record<string, unknown>;
}

let cache: { at: number; models: Map<string, RuntimeModelSpec> } | null = null;
const secretCache = new Map<string, { at: number; apiKey: string }>();
const CACHE_MS = 30_000;
const TEST_PROVIDER_ENV: Record<string, { baseUrl: string; apiKey: string }> = {
  default: { baseUrl: "LLM_BASE_URL", apiKey: "LLM_API_KEY" },
  zhipu: { baseUrl: "ZHIPU_BASE_URL", apiKey: "ZHIPU_API_KEY" },
  deepseek: { baseUrl: "DEEPSEEK_BASE_URL", apiKey: "DEEPSEEK_API_KEY" },
  dashscope: { baseUrl: "DASHSCOPE_BASE_URL", apiKey: "DASHSCOPE_API_KEY" },
  mimo: { baseUrl: "XIAOMI_MIMO_BASE_URL", apiKey: "XIAOMI_MIMO_API_KEY" },
};

export function invalidateModelCatalogCache(): void {
  cache = null;
  secretCache.clear();
}

export async function listRuntimeModels(): Promise<RuntimeModelSpec[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return [...cache.models.values()];
  const rows = await sql<ModelRow[]>`
    SELECT m.id, m.provider_id, p.name AS provider_name, p.service, m.model_id, p.api_base_url,
           p.api_key_ciphertext, p.api_key_iv, p.api_key_tag, m.context_window,
           m.input_per_mtok, m.output_per_mtok, m.currency, m.max_token_bonus, m.vision, m.json_mode, m.extra
    FROM model_catalog m JOIN model_providers p ON p.id = m.provider_id
    WHERE m.is_active AND p.is_active
    ORDER BY p.name, m.name, m.id`;
  const models = new Map<string, RuntimeModelSpec>();
  for (const row of rows) {
    const model: RuntimeModelSpec = {
      key: row.id,
      providerId: row.provider_id,
      providerName: row.provider_name,
      service: row.service,
      model: row.model_id,
      baseUrl: row.api_base_url,
      apiKey: null,
      contextWindow: row.context_window,
      inputPerMtok: row.input_per_mtok === null ? null : Number(row.input_per_mtok),
      outputPerMtok: row.output_per_mtok === null ? null : Number(row.output_per_mtok),
      currency: row.currency,
      maxTokenBonus: row.max_token_bonus,
      vision: row.vision,
      jsonMode: row.json_mode,
      extra: row.extra,
      configured: !!row.api_base_url && !!row.api_key_ciphertext && !!row.api_key_iv && !!row.api_key_tag && !!row.model_id,
    };
    models.set(row.id, model);
  }
  cache = { at: Date.now(), models };
  return [...models.values()];
}

export async function getRuntimeModel(key: string): Promise<RuntimeModelSpec | null> {
  const model = (await listRuntimeModels()).find((item) => item.key === key);
  if (!model) return null;
  // Legacy provider environment variables are read only by the isolated test harness, which points
  // them at local stubs. Production and development calls always use the database catalog.
  if (process.env.AI_HOT_MODEL_TEST_ENV === "1") {
    const env = TEST_PROVIDER_ENV[model.providerId];
    const baseUrl = env ? process.env[env.baseUrl] || model.baseUrl : model.baseUrl;
    const apiKey = env ? process.env[env.apiKey] || model.apiKey : model.apiKey;
    const actualModel = model.key === "default" ? process.env.LLM_MODEL || model.model : model.model;
    const extra = model.key === "default" && process.env.LLM_EXTRA_JSON
      ? JSON.parse(process.env.LLM_EXTRA_JSON) as Record<string, unknown>
      : model.extra;
    return {
      ...model,
      model: actualModel,
      baseUrl,
      apiKey,
      extra,
      jsonMode: model.key === "default" ? process.env.LLM_JSON_MODE !== "false" : model.jsonMode,
      vision: model.key === "default" ? process.env.LLM_VISION === "true" : model.vision,
      configured: !!baseUrl && !!apiKey && !!actualModel,
    };
  }
  if (!model.configured) return model;
  const cached = secretCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return { ...model, apiKey: cached.apiKey };
  const [row] = await sql<{ api_key_ciphertext: string | null; api_key_iv: string | null; api_key_tag: string | null }[]>`
    SELECT p.api_key_ciphertext, p.api_key_iv, p.api_key_tag
    FROM model_catalog m JOIN model_providers p ON p.id = m.provider_id
    WHERE m.id = ${key} AND m.is_active AND p.is_active`;
  if (!row?.api_key_ciphertext || !row.api_key_iv || !row.api_key_tag) return { ...model, configured: false };
  const apiKey = decryptModelKey({ ciphertext: row.api_key_ciphertext, iv: row.api_key_iv, tag: row.api_key_tag });
  secretCache.set(key, { at: Date.now(), apiKey });
  return { ...model, apiKey };
}
