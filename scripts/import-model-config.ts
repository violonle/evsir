// One-time move from legacy model environment variables into the encrypted database catalog.
// It never prints API keys and never contacts providers. Re-running does not overwrite admin edits.
import { credential } from "@evsir/backend/config";
import { closeDb, sql } from "@evsir/backend/db";
import { encryptModelKey } from "@evsir/backend/providers/model-vault";

const providers = [
  { id: "default", baseUrl: "LLM_BASE_URL", apiKey: "LLM_API_KEY", model: "LLM_MODEL" },
  { id: "zhipu", baseUrl: "ZHIPU_BASE_URL", apiKey: "ZHIPU_API_KEY" },
  { id: "deepseek", baseUrl: "DEEPSEEK_BASE_URL", apiKey: "DEEPSEEK_API_KEY" },
  { id: "dashscope", baseUrl: "DASHSCOPE_BASE_URL", apiKey: "DASHSCOPE_API_KEY" },
  { id: "mimo", baseUrl: "XIAOMI_MIMO_BASE_URL", apiKey: "XIAOMI_MIMO_API_KEY" },
] as const;

const capabilities = {
  prefilter: "PREFILTER_MODEL",
  score: "SCORE_MODEL",
  understand: "UNDERSTAND_MODEL",
  summarize: "SUMMARIZE_MODEL",
  structure: "STRUCTURE_MODEL",
  group: "GROUP_MODEL",
  groupReview: "GROUP_REVIEW_MODEL",
  digest: "DIGEST_MODEL",
  report: "REPORT_MODEL",
  translate: "TRANSLATE_MODEL",
  monitor: "MONITOR_MODEL",
} as const;

let importedProviders = 0;
for (const legacy of providers) {
  const [row] = await sql<{ id: string; api_key_ciphertext: string | null; updated_by: string }[]>`
    SELECT id, api_key_ciphertext, updated_by FROM model_providers WHERE id = ${legacy.id}`;
  if (!row) continue;
  const configuredUrl = credential("models", legacy.baseUrl);
  const configuredKey = credential("models", legacy.apiKey);
  const defaultModel = "model" in legacy ? credential("models", legacy.model) : null;
  const mayImportLegacyConfig = row.updated_by === "migration" || row.updated_by === "model-config-import";
  const shouldImportKey = !row.api_key_ciphertext && mayImportLegacyConfig && !!configuredKey;
  const encrypted = shouldImportKey ? encryptModelKey(configuredKey!) : null;
  const mayImportUrl = mayImportLegacyConfig;
  if ((configuredUrl && mayImportUrl) || encrypted) {
    await sql`UPDATE model_providers SET
        api_base_url = CASE WHEN ${!!(configuredUrl && mayImportUrl)} THEN ${configuredUrl?.replace(/\/+$/, "") ?? ""} ELSE api_base_url END,
        api_key_ciphertext = coalesce(api_key_ciphertext, ${encrypted?.ciphertext ?? null}),
        api_key_iv = coalesce(api_key_iv, ${encrypted?.iv ?? null}),
        api_key_tag = coalesce(api_key_tag, ${encrypted?.tag ?? null}),
        api_key_hint = coalesce(api_key_hint, ${encrypted?.hint ?? null}),
        updated_by = 'model-config-import', updated_at = now()
      WHERE id = ${legacy.id}`;
    importedProviders += 1;
  }
  if (defaultModel && legacy.id === "default") {
    await sql`UPDATE model_catalog SET model_id = ${defaultModel}, updated_by = 'model-config-import', updated_at = now()
      WHERE id = 'default' AND model_id IN ('', 'default') AND updated_by IN ('migration', 'model-config-import')`;
  }
}

const extra = credential("models", "LLM_EXTRA_JSON");
if (extra) {
  const parsed = JSON.parse(extra) as unknown;
  if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") throw new Error("LLM_EXTRA_JSON must be a JSON object");
  await sql`UPDATE model_catalog SET extra = ${sql.json(parsed as never)}, updated_by = 'model-config-import', updated_at = now()
    WHERE id = 'default' AND updated_by IN ('migration', 'model-config-import')`;
}
const defaultVision = credential("models", "LLM_VISION");
if (defaultVision) await sql`UPDATE model_catalog SET vision = ${defaultVision === "true"}, updated_by = 'model-config-import', updated_at = now() WHERE id = 'default' AND updated_by IN ('migration', 'model-config-import')`;
const defaultJson = credential("models", "LLM_JSON_MODE");
if (defaultJson) await sql`UPDATE model_catalog SET json_mode = ${defaultJson !== "false"}, updated_by = 'model-config-import', updated_at = now() WHERE id = 'default' AND updated_by IN ('migration', 'model-config-import')`;

let importedCapabilities = 0;
for (const [capability, envName] of Object.entries(capabilities)) {
  const model = credential("models", envName);
  if (!model) continue;
  const [exists] = await sql<{ id: string }[]>`
    SELECT m.id FROM model_catalog m JOIN model_providers p ON p.id = m.provider_id
    WHERE m.id = ${model} AND m.is_active AND p.is_active AND p.api_key_ciphertext IS NOT NULL AND p.api_base_url <> '' AND m.model_id <> ''`;
  if (!exists) continue;
  const result = await sql`INSERT INTO settings (key, value, updated_by) VALUES (${`models.${capability}`}, ${sql.json({ model })}, 'model-config-import') ON CONFLICT (key) DO NOTHING`;
  importedCapabilities += result.count;
}

console.log(`Imported ${importedProviders} provider configuration(s) and ${importedCapabilities} capability selection(s). No model calls were made.`);
await closeDb();
