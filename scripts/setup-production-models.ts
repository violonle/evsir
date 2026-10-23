import { sql } from "@evsir/backend/db";
import { invalidateModelCatalogCache } from "@evsir/backend/providers/model-catalog";
import { invalidateModelCache } from "@evsir/backend/editorial/models";

async function setupDashscope() {
  console.log("Setting up dashscope models...");
  await sql`UPDATE model_providers SET is_active = true WHERE id = 'dashscope'`;

  const models = [
    {
      id: "qwen-flash",
      provider_id: "dashscope",
      name: "Qwen Flash (百炼)",
      model_id: "qwen-flash",
      context_window: 128000,
      input_per_mtok: "0.1",
      output_per_mtok: "0.2",
      currency: "CNY",
      max_token_bonus: 0,
      vision: true,
      json_mode: true,
      is_active: true,
    },
    {
      id: "qwen-plus",
      provider_id: "dashscope",
      name: "Qwen Plus (百炼)",
      model_id: "qwen-plus",
      context_window: 128000,
      input_per_mtok: "0.8",
      output_per_mtok: "2.0",
      currency: "CNY",
      max_token_bonus: 0,
      vision: true,
      json_mode: true,
      is_active: true,
    },
    {
      id: "qwen3.8-max",
      provider_id: "dashscope",
      name: "Qwen 3.8 Max (百炼)",
      model_id: "qwen3.8-max",
      context_window: 128000,
      input_per_mtok: "6.0",
      output_per_mtok: "18.0",
      currency: "CNY",
      max_token_bonus: 0,
      vision: true,
      json_mode: true,
      is_active: true,
    },
  ];

  for (const m of models) {
    await sql`
      INSERT INTO model_catalog (
        id, provider_id, name, model_id, context_window, input_per_mtok, output_per_mtok,
        currency, max_token_bonus, vision, json_mode, extra, is_active, created_by, updated_by
      ) VALUES (
        ${m.id}, ${m.provider_id}, ${m.name}, ${m.model_id}, ${m.context_window},
        ${m.input_per_mtok}, ${m.output_per_mtok}, ${m.currency}, ${m.max_token_bonus},
        ${m.vision}, ${m.json_mode}, ${sql.json({})}, ${m.is_active}, 'admin', 'admin'
      )
      ON CONFLICT (id) DO UPDATE SET
        provider_id = EXCLUDED.provider_id,
        name = EXCLUDED.name,
        model_id = EXCLUDED.model_id,
        is_active = true,
        updated_at = now(),
        updated_by = 'admin'
    `;
    console.log("Configured model:", m.id);
  }

  const capMap: Record<string, string> = {
    prefilter: "qwen-flash",
    score: "qwen-plus",
    understand: "qwen-plus",
    summarize: "qwen-flash",
    structure: "qwen-flash",
    group: "qwen-plus",
    groupReview: "qwen-plus",
    digest: "qwen-plus",
    report: "qwen3.8-max",
    translate: "qwen-flash",
    monitor: "qwen-flash",
  };

  for (const [cap, modelId] of Object.entries(capMap)) {
    const key = `models.${cap}`;
    await sql`
      INSERT INTO settings (key, value, updated_at)
      VALUES (${key}, ${sql.json({ model: modelId })}, now())
      ON CONFLICT (key) DO UPDATE SET
        value = EXCLUDED.value,
        updated_at = now()
    `;
  }

  invalidateModelCatalogCache();
  invalidateModelCache();
  console.log("All capabilities successfully bound to Dashscope models!");
}

setupDashscope()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
