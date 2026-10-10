import { z } from "zod";
import { sql } from "../db.ts";
import { CAPABILITIES } from "../editorial/models.ts";
import { invalidateModelCatalogCache } from "../providers/model-catalog.ts";
import { encryptModelKey } from "../providers/model-vault.ts";
import { audit } from "./auth.ts";

const SLUG = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const ProviderId = z.string().regex(SLUG);
const ModelExtra = z.record(z.string(), z.unknown()).superRefine((value, context) => {
  if (JSON.stringify(value).length > 10_000) context.addIssue({ code: "custom", message: "额外参数不能超过 10 KB" });
});
const CreateProvider = z.object({
  id: ProviderId,
  service: ProviderId,
  name: z.string().trim().min(1).max(120),
  apiBaseUrl: z.string().trim().min(1).max(500),
  apiKey: z.string().trim().min(1).max(4096),
  reason: z.string().trim().min(1).max(1000),
}).strict();
const UpdateProvider = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  apiBaseUrl: z.string().trim().min(1).max(500).optional(),
  apiKey: z.string().trim().max(4096).optional(),
  clearApiKey: z.boolean().optional(),
  isActive: z.boolean().optional(),
  reason: z.string().trim().min(1).max(1000),
}).strict();
const CreateModel = z.object({
  id: ProviderId,
  providerId: ProviderId,
  name: z.string().trim().min(1).max(120),
  modelId: z.string().trim().min(1).max(200),
  contextWindow: z.number().int().min(512).max(2_000_000).default(128_000),
  inputPerMtok: z.number().finite().min(0).max(1_000_000).nullable().default(null),
  outputPerMtok: z.number().finite().min(0).max(1_000_000).nullable().default(null),
  currency: z.enum(["CNY", "USD"]).default("CNY"),
  maxTokenBonus: z.number().int().min(0).max(32_000).default(0),
  vision: z.boolean().default(false),
  jsonMode: z.boolean().default(true),
  extra: ModelExtra.default({}),
  reason: z.string().trim().min(1).max(1000),
}).strict();
const UpdateModel = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  modelId: z.string().trim().min(1).max(200).optional(),
  contextWindow: z.number().int().min(512).max(2_000_000).optional(),
  inputPerMtok: z.number().finite().min(0).max(1_000_000).nullable().optional(),
  outputPerMtok: z.number().finite().min(0).max(1_000_000).nullable().optional(),
  currency: z.enum(["CNY", "USD"]).optional(),
  maxTokenBonus: z.number().int().min(0).max(32_000).optional(),
  vision: z.boolean().optional(),
  jsonMode: z.boolean().optional(),
  extra: ModelExtra.optional(),
  isActive: z.boolean().optional(),
  reason: z.string().trim().min(1).max(1000),
}).strict();

function conflict(message: string) {
  return Object.assign(new Error(message), { statusCode: 409 });
}

function baseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw Object.assign(new Error("请输入完整的模型服务地址"), { statusCode: 400 });
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw Object.assign(new Error("模型服务地址只支持 HTTP 或 HTTPS"), { statusCode: 400 });
  if (url.username || url.password || url.search || url.hash) throw Object.assign(new Error("服务地址不能包含账号、密码、查询参数或片段"), { statusCode: 400 });
  if (url.protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw Object.assign(new Error("外部模型服务必须使用 HTTPS"), { statusCode: 400 });
  return url.toString().replace(/\/+$/, "");
}

function masked(hint: string | null): string | null {
  return hint ? `••••${hint}` : null;
}

export async function modelCatalogOverview() {
  const rows = await sql<Array<{
    provider_id: string; provider_name: string; service: string; api_base_url: string;
    api_key_hint: string | null; provider_active: boolean; provider_created_at: Date;
    model_id: string | null; model_name: string | null; actual_model_id: string | null; context_window: number | null;
    input_per_mtok: string | null; output_per_mtok: string | null; currency: string | null; max_token_bonus: number | null;
    vision: boolean | null; json_mode: boolean | null; extra: Record<string, unknown> | null; model_active: boolean | null;
  }>>`
    SELECT p.id AS provider_id, p.name AS provider_name, p.service, p.api_base_url, p.api_key_hint,
           p.is_active AS provider_active, p.created_at AS provider_created_at,
           m.id AS model_id, m.name AS model_name, m.model_id AS actual_model_id, m.context_window,
           m.input_per_mtok, m.output_per_mtok, m.currency, m.max_token_bonus,
           m.vision, m.json_mode, m.extra, m.is_active AS model_active
    FROM model_providers p LEFT JOIN model_catalog m ON m.provider_id = p.id
    ORDER BY p.name, m.name, m.id`;
  const providers = new Map<string, {
    id: string; name: string; service: string; apiBaseUrl: string; apiKeyMasked: string | null;
    isActive: boolean; createdAt: string; models: Array<Record<string, unknown>>; capabilitiesUsing: string[];
  }>();
  const overrideRows = await sql<{ key: string; value: { model?: string } }[]>`SELECT key, value FROM settings WHERE key LIKE 'models.%'`;
  const overrideByCapability: Record<string, string> = {};
  for (const row of overrideRows) if (row.value?.model) overrideByCapability[row.key.slice("models.".length)] = row.value.model;
  const usageByModel = new Map<string, Set<string>>();
  for (const [key, capability] of Object.entries(CAPABILITIES)) {
    const model = overrideByCapability[key] ?? capability.default;
    const usedBy = usageByModel.get(model) ?? new Set<string>();
    usedBy.add(capability.label);
    usageByModel.set(model, usedBy);
  }
  for (const row of rows) {
    let provider = providers.get(row.provider_id);
    if (!provider) {
      provider = {
        id: row.provider_id,
        name: row.provider_name,
        service: row.service,
        apiBaseUrl: row.api_base_url,
        apiKeyMasked: masked(row.api_key_hint),
        isActive: row.provider_active,
        createdAt: row.provider_created_at.toISOString(),
        models: [],
        capabilitiesUsing: [],
      };
      providers.set(row.provider_id, provider);
    }
    if (row.model_id) provider.models.push({
      id: row.model_id,
      name: row.model_name,
      modelId: row.actual_model_id,
      contextWindow: row.context_window,
      inputPerMtok: row.input_per_mtok === null ? null : Number(row.input_per_mtok),
      outputPerMtok: row.output_per_mtok === null ? null : Number(row.output_per_mtok),
      currency: row.currency,
      maxTokenBonus: row.max_token_bonus,
      vision: row.vision,
      jsonMode: row.json_mode,
      extra: row.extra,
      isActive: row.model_active,
      capabilitiesUsing: [...(usageByModel.get(row.model_id) ?? [])],
    });
  }
  for (const provider of providers.values()) {
    provider.capabilitiesUsing = [...new Set(provider.models.flatMap((model) => model.capabilitiesUsing as string[]))];
  }
  return { providers: [...providers.values()] };
}

export async function createModelProvider(input: unknown, actor: string) {
  const value = CreateProvider.parse(input);
  const url = baseUrl(value.apiBaseUrl);
  const secret = encryptModelKey(value.apiKey);
  const [existing] = await sql<{ id: string }[]>`SELECT id FROM model_providers WHERE id = ${value.id} OR service = ${value.service} OR name = ${value.name}`;
  if (existing) throw conflict("供应商 ID、服务标识或名称已存在");
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO model_providers (id, name, service, api_base_url, api_key_ciphertext, api_key_iv, api_key_tag, api_key_hint, created_by, updated_by)
      VALUES (${value.id}, ${value.name}, ${value.service}, ${url}, ${secret.ciphertext}, ${secret.iv}, ${secret.tag}, ${secret.hint}, ${actor}, ${actor})`;
    await tx`INSERT INTO budgets (service, per_minute, per_hour, per_day, note)
      VALUES (${value.service}, 100, 2000, 20000, '后台新增供应商的默认调用熔断；请按供应商额度在设置中调整')
      ON CONFLICT (service) DO NOTHING`;
  });
  await audit(actor, "models.provider.create", `model-provider:${value.id}`, value.reason, null, { id: value.id, name: value.name, service: value.service, apiBaseUrl: url, apiKeyConfigured: true, defaultBudget: "100/minute, 2000/hour, 20000/day if no budget existed" });
  return { id: value.id };
}

export async function updateModelProvider(id: string, input: unknown, actor: string) {
  const patch = UpdateProvider.parse(input);
  const [before] = await sql<Array<{ name: string; api_base_url: string; api_key_ciphertext: string | null; api_key_iv: string | null; api_key_tag: string | null; api_key_hint: string | null; is_active: boolean }>>`SELECT name, api_base_url, api_key_ciphertext, api_key_iv, api_key_tag, api_key_hint, is_active FROM model_providers WHERE id = ${id}`;
  if (!before) return null;
  if (patch.isActive === false || patch.clearApiKey === true) {
    const used = await activeProviderModelUse(id);
    if (used.length) throw conflict(`供应商正在被分析能力使用：${used.join("、")}，请先为这些能力切换模型`);
  }
  const encrypted = patch.apiKey?.trim() ? encryptModelKey(patch.apiKey) : null;
  const url = patch.apiBaseUrl ? baseUrl(patch.apiBaseUrl) : before.api_base_url;
  const nextKey = patch.clearApiKey ? null : encrypted ?? (before.api_key_ciphertext ? { ciphertext: before.api_key_ciphertext, iv: before.api_key_iv!, tag: before.api_key_tag!, hint: before.api_key_hint! } : null);
  await sql`UPDATE model_providers SET
      name = ${patch.name ?? before.name}, api_base_url = ${url},
      api_key_ciphertext = ${nextKey?.ciphertext ?? null}, api_key_iv = ${nextKey?.iv ?? null},
      api_key_tag = ${nextKey?.tag ?? null}, api_key_hint = ${nextKey?.hint ?? null},
      is_active = ${patch.isActive ?? before.is_active}, updated_by = ${actor}, updated_at = now()
    WHERE id = ${id}`;
  invalidateModelCatalogCache();
  await audit(actor, "models.provider.update", `model-provider:${id}`, patch.reason,
    { name: before.name, apiBaseUrl: before.api_base_url, apiKeyConfigured: !!before.api_key_ciphertext, isActive: before.is_active },
    { name: patch.name ?? before.name, apiBaseUrl: url, apiKeyConfigured: !!nextKey, isActive: patch.isActive ?? before.is_active });
  return { id };
}

async function activeProviderModelUse(providerId: string): Promise<string[]> {
  const [rows, defaultRows] = await Promise.all([
    sql<{ capability: string }[]>`
    SELECT substring(key from 8) AS capability FROM settings
      WHERE key LIKE 'models.%' AND value->>'model' IN (SELECT id FROM model_catalog WHERE provider_id = ${providerId})`,
    sql<{ id: string }[]>`SELECT id FROM model_catalog WHERE provider_id = ${providerId}`,
  ]);
  const defaults = new Set(defaultRows.map((row) => row.id));
  return [...new Set([
    ...rows.map((row) => row.capability),
    ...Object.entries(CAPABILITIES).filter(([, capability]) => defaults.has(capability.default)).map(([key]) => key),
  ])];
}

async function modelUse(id: string): Promise<string[]> {
  const rows = await sql<{ capability: string }[]>`SELECT substring(key from 8) AS capability FROM settings WHERE key LIKE 'models.%' AND value->>'model' = ${id}`;
  const defaults = Object.entries(CAPABILITIES).filter(([, capability]) => capability.default === id).map(([key]) => key);
  return [...new Set([...rows.map((row) => row.capability), ...defaults])];
}

export async function deleteModelProvider(id: string, reason: string, actor: string) {
  if (!reason.trim()) throw Object.assign(new Error("reason is required"), { statusCode: 400 });
  const [before] = await sql<{ name: string; service: string }[]>`SELECT name, service FROM model_providers WHERE id = ${id}`;
  if (!before) return null;
  const [count] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM model_catalog WHERE provider_id = ${id}`;
  if (count?.n) throw conflict("请先删除该供应商下的模型");
  await sql`DELETE FROM model_providers WHERE id = ${id}`;
  invalidateModelCatalogCache();
  await audit(actor, "models.provider.delete", `model-provider:${id}`, reason, before, null);
  return { id };
}

export async function createCatalogModel(input: unknown, actor: string) {
  const value = CreateModel.parse(input);
  const [provider] = await sql<{ is_active: boolean }[]>`SELECT is_active FROM model_providers WHERE id = ${value.providerId}`;
  if (!provider) throw Object.assign(new Error("供应商不存在"), { statusCode: 404 });
  const [duplicate] = await sql<{ id: string }[]>`SELECT id FROM model_catalog WHERE id = ${value.id}`;
  if (duplicate) throw conflict("模型目录 ID 已存在");
  await sql`
    INSERT INTO model_catalog (id, provider_id, name, model_id, context_window, input_per_mtok, output_per_mtok, currency, max_token_bonus, vision, json_mode, extra, created_by, updated_by)
    VALUES (${value.id}, ${value.providerId}, ${value.name}, ${value.modelId}, ${value.contextWindow}, ${value.inputPerMtok}, ${value.outputPerMtok}, ${value.currency}, ${value.maxTokenBonus}, ${value.vision}, ${value.jsonMode}, ${sql.json(value.extra as never)}, ${actor}, ${actor})`;
  invalidateModelCatalogCache();
  await audit(actor, "models.catalog.create", `model:${value.id}`, value.reason, null, { ...value, apiKey: undefined });
  return { id: value.id };
}

export async function updateCatalogModel(id: string, input: unknown, actor: string) {
  const patch = UpdateModel.parse(input);
  const [before] = await sql<Array<{ provider_id: string; name: string; model_id: string; context_window: number; input_per_mtok: string | null; output_per_mtok: string | null; currency: string; max_token_bonus: number; vision: boolean; json_mode: boolean; extra: Record<string, unknown>; is_active: boolean }>>`
    SELECT provider_id, name, model_id, context_window, input_per_mtok, output_per_mtok, currency, max_token_bonus, vision, json_mode, extra, is_active FROM model_catalog WHERE id = ${id}`;
  if (!before) return null;
  const usedBy = await modelUse(id);
  if (patch.isActive === false && usedBy.length) throw conflict(`模型正在被分析能力使用：${usedBy.join("、")}`);
  const after = {
    name: patch.name ?? before.name,
    modelId: patch.modelId ?? before.model_id,
    contextWindow: patch.contextWindow ?? before.context_window,
    inputPerMtok: patch.inputPerMtok === undefined ? before.input_per_mtok : patch.inputPerMtok,
    outputPerMtok: patch.outputPerMtok === undefined ? before.output_per_mtok : patch.outputPerMtok,
    currency: patch.currency ?? before.currency,
    maxTokenBonus: patch.maxTokenBonus ?? before.max_token_bonus,
    vision: patch.vision ?? before.vision,
    jsonMode: patch.jsonMode ?? before.json_mode,
    extra: patch.extra ?? before.extra,
    isActive: patch.isActive ?? before.is_active,
  };
  await sql`UPDATE model_catalog SET name = ${after.name}, model_id = ${after.modelId}, context_window = ${after.contextWindow},
      input_per_mtok = ${after.inputPerMtok}, output_per_mtok = ${after.outputPerMtok}, currency = ${after.currency},
      max_token_bonus = ${after.maxTokenBonus}, vision = ${after.vision}, json_mode = ${after.jsonMode}, extra = ${sql.json(after.extra as never)},
      is_active = ${after.isActive}, updated_by = ${actor}, updated_at = now() WHERE id = ${id}`;
  invalidateModelCatalogCache();
  await audit(actor, "models.catalog.update", `model:${id}`, patch.reason,
    { name: before.name, modelId: before.model_id, isActive: before.is_active },
    { name: after.name, modelId: after.modelId, isActive: after.isActive });
  return { id };
}

export async function deleteCatalogModel(id: string, reason: string, actor: string) {
  if (!reason.trim()) throw Object.assign(new Error("reason is required"), { statusCode: 400 });
  const [before] = await sql<{ name: string; model_id: string }[]>`SELECT name, model_id FROM model_catalog WHERE id = ${id}`;
  if (!before) return null;
  const usedBy = await modelUse(id);
  if (usedBy.length) throw conflict(`模型正在被分析能力使用：${usedBy.join("、")}`);
  await sql`DELETE FROM model_catalog WHERE id = ${id}`;
  invalidateModelCatalogCache();
  await audit(actor, "models.catalog.delete", `model:${id}`, reason, before, null);
  return { id };
}
