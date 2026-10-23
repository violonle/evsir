// Admin "模型与评测": the model each capability uses and where that choice comes from,
// the prompt versions in use, quality / latency / cost of the last days per model, the switch history
// and the SelectBench runs that compare models on the same batch. A switch is audited and applies to
// new work only.
import { sql } from "../db.ts";
import { CAPABILITIES, invalidateModelCache, modelSources, type Capability, type CapabilityKey } from "../editorial/models.ts";
import { getRuntimeModel, invalidateModelCatalogCache, listRuntimeModels } from "../providers/model-catalog.ts";
import { audit } from "./auth.ts";

interface UsageRow {
  purpose: string;
  model: string | null;
  prompt_version: string | null;
  last_call_at: Date;
  calls: number;
  ok: number;
  failed: number;
  unknown: number;
  p50: number | null;
  p95: number | null;
  tokens_in: string | null;
  tokens_out: string | null;
  actual_cost: string | null;
  currency: string | null;
}

export async function modelsOverview(days = 7) {
  const since = new Date(Date.now() - days * 86400_000);
  const [sources, usage, prices, history, benches, catalog] = await Promise.all([
    modelSources(),
    sql<UsageRow[]>`
      SELECT r.purpose, a.model, r.request->>'promptVersion' AS prompt_version, max(a.started_at) AS last_call_at, count(*)::int AS calls,
             count(*) FILTER (WHERE a.status = 'received')::int AS ok,
             count(*) FILTER (WHERE a.status = 'failed')::int AS failed,
             count(*) FILTER (WHERE a.status = 'unknown')::int AS unknown,
             percentile_disc(0.5) WITHIN GROUP (ORDER BY a.latency_ms) AS p50,
             percentile_disc(0.95) WITHIN GROUP (ORDER BY a.latency_ms) AS p95,
             sum((a.usage->>'prompt_tokens')::bigint) AS tokens_in, sum((a.usage->>'completion_tokens')::bigint) AS tokens_out,
             sum(a.cost) FILTER (WHERE a.cost_basis = 'actual') AS actual_cost, max(a.currency) AS currency
      FROM receipt_attempts a JOIN receipts r ON r.id = a.receipt_id
      WHERE a.started_at >= ${since} AND a.origin = 'live' AND a.model IS NOT NULL
      GROUP BY 1, 2, 3 ORDER BY max(a.started_at) DESC, count(*) DESC, 1, 2, 3`,
    sql<{ service: string; model: string; currency: string; input_per_mtok: string | null; output_per_mtok: string | null }[]>`
      SELECT service, model, currency, input_per_mtok, output_per_mtok FROM service_prices`,
    sql<{ at: Date; actor: string; subject: string; reason: string | null; before: unknown; after: unknown }[]>`
      SELECT created_at AS at, actor, subject, reason, before, after FROM audit_log WHERE action = 'models.switch' ORDER BY created_at DESC LIMIT 30`,
    sql<{ id: string; label: string; sample_size: number; prompt_version: string | null; models: string[]; summary: unknown; created_at: Date }[]>`
      SELECT id, label, sample_size, prompt_version, models,
             (SELECT coalesce(jsonb_object_agg(key, value - 'sweep'), '{}'::jsonb) FROM jsonb_each(r.summary)) AS summary,
      created_at FROM selectbench_runs r ORDER BY created_at DESC LIMIT 8`,
    listRuntimeModels(),
  ]);
  const serviceOf = (model: string) => catalog.find((m) => m.model === model || m.key === model)?.service ?? null;
  const priced = (u: UsageRow) => {
    const service = u.model ? serviceOf(u.model) : null;
    const p = prices.find((x) => x.service === service && x.model === u.model) ?? prices.find((x) => x.service === service && x.model === "");
    const registered = catalog.find((m) => m.service === service && m.model === u.model);
    const input = registered?.inputPerMtok ?? (p?.input_per_mtok === null || p?.input_per_mtok === undefined ? null : Number(p.input_per_mtok));
    const output = registered?.outputPerMtok ?? (p?.output_per_mtok === null || p?.output_per_mtok === undefined ? null : Number(p.output_per_mtok));
    if (input === null && output === null) return null;
    return { amount: (Number(u.tokens_in ?? 0) / 1e6) * (input ?? 0) + (Number(u.tokens_out ?? 0) / 1e6) * (output ?? 0), currency: registered?.currency ?? p?.currency ?? "CNY" };
  };
  const capabilities = (Object.entries(CAPABILITIES) as Array<[CapabilityKey, Capability]>).map(([key, c]) => ({
    key,
    label: c.label,
    defaultModel: c.default,
    vision: !!c.vision,
    current: { ...sources[key]!, configured: catalog.find((model) => model.key === sources[key]!.model)?.configured ?? false },
    usage: usage
      .filter((u) => c.purposes.includes(u.purpose))
      .slice(0, 5)
      .map((u) => ({
        purpose: u.purpose,
        model: u.model,
        promptVersion: u.prompt_version,
        calls: u.calls,
        ok: u.ok,
        failed: u.failed,
        unknown: u.unknown,
        p50: u.p50,
        p95: u.p95,
        tokensIn: Number(u.tokens_in ?? 0),
        tokensOut: Number(u.tokens_out ?? 0),
        actualCost: u.actual_cost === null ? null : Number(u.actual_cost),
        currency: u.currency,
        estimate: priced(u),
      })),
  }));
  const choices = catalog.map((m) => ({ key: m.key, service: m.service, provider: m.providerName, vision: !!m.vision, configured: m.configured }));
  return { days, capabilities, choices, history, benches };
}

/** Switches a capability to another registered model (or back to the environment/default when null). */
export async function switchModel(capability: string, model: string | null, reason: string, actor: string) {
  const c = (CAPABILITIES as Record<string, Capability>)[capability];
  if (!c) throw Object.assign(new Error("unknown capability"), { statusCode: 400 });
  if (!reason.trim()) throw Object.assign(new Error("a reason is required"), { statusCode: 400 });
  if (model !== null) {
    const spec = await getRuntimeModel(model);
    if (!spec) throw Object.assign(new Error("unknown or inactive model"), { statusCode: 400 });
    if (!spec.configured) throw Object.assign(new Error("model provider is not configured"), { statusCode: 400 });
    if (c.vision && !spec.vision) throw Object.assign(new Error("this capability needs a vision model"), { statusCode: 400 });
  }
  const before = (await modelSources())[capability];
  if (model === null) await sql`DELETE FROM settings WHERE key = ${`models.${capability}`}`;
  else {
    await sql`INSERT INTO settings (key, value, updated_by) VALUES (${`models.${capability}`}, ${sql.json({ model })}, ${actor})
              ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  }
  invalidateModelCache();
  invalidateModelCatalogCache();
  const after = (await modelSources())[capability];
  await audit(actor, "models.switch", `capability:${capability}`, reason, before ?? null, after ?? null);
  return { capability, before, after };
}

/** Batch assigns a set of capabilities to a specified registered model. */
export async function batchAssignModelCapabilities(modelKey: string, capabilities: string[], reason: string, actor: string) {
  if (!reason.trim()) throw Object.assign(new Error("a reason is required"), { statusCode: 400 });
  const spec = await getRuntimeModel(modelKey);
  if (!spec) throw Object.assign(new Error("unknown or inactive model"), { statusCode: 400 });
  if (!spec.configured) throw Object.assign(new Error("model provider is not configured"), { statusCode: 400 });

  const allCaps = CAPABILITIES as Record<string, Capability>;
  const beforeSources = await modelSources();
  const results = [];

  for (const [capKey, cap] of Object.entries(allCaps)) {
    const shouldHave = capabilities.includes(capKey);
    const currentModel = beforeSources[capKey]?.model;
    const isCurrentlyAssigned = currentModel === modelKey;

    if (shouldHave && !isCurrentlyAssigned) {
      if (cap.vision && !spec.vision) {
        throw Object.assign(new Error(`能力「${cap.label}」需要视觉多模态模型`), { statusCode: 400 });
      }
      await sql`INSERT INTO settings (key, value, updated_by) VALUES (${`models.${capKey}`}, ${sql.json({ model: modelKey })}, ${actor})
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
      results.push({ capability: capKey, assigned: true });
    } else if (!shouldHave && isCurrentlyAssigned) {
      // 移除该模型在该能力上的覆盖，恢复默认
      await sql`DELETE FROM settings WHERE key = ${`models.${capKey}`}`;
      results.push({ capability: capKey, assigned: false });
    }
  }

  invalidateModelCache();
  invalidateModelCatalogCache();
  const afterSources = await modelSources();
  await audit(actor, "models.batch_assign", `model:${modelKey}`, reason, beforeSources, afterSources);
  return { model: modelKey, results, after: afterSources };
}

