import "./setup.ts";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { modelsOverview } from "@evsir/backend/admin/models";
import { closeDb, sql } from "@evsir/backend/db";
import { tag } from "./setup.ts";

const logicalKeyPrefix = `admin-model-usage-${tag()}`;

after(async () => closeDb());

test("model usage keeps only the five most recent rows for a capability", async () => {
  try {
    for (let i = 0; i < 7; i++) {
      const model = `${logicalKeyPrefix}-${i}`;
      const [receipt] = await sql<{ id: number }[]>`
        INSERT INTO receipts (logical_key, service, model, purpose, status, request, attempts)
        VALUES (${`${logicalKeyPrefix}:${i}`}, 'deepseek', ${model}, 'prefilter_article', 'received', ${sql.json({ promptVersion: "test" })}, 1)
        RETURNING id`;
      await sql`
        INSERT INTO receipt_attempts (receipt_id, attempt, service, model, status, request_id, usage, latency_ms, started_at, finished_at)
        VALUES (${receipt!.id}, 1, 'deepseek', ${model}, 'received', ${`test-${i}`}, ${sql.json({ prompt_tokens: 10, completion_tokens: 5 })}, 100,
          now() + ${i} * interval '10 seconds', now() + ${i} * interval '10 seconds')`;
    }

    const overview = await modelsOverview(1);
    const usage = overview.capabilities.find((capability) => capability.key === "prefilter")!.usage
      .filter((row) => row.model?.startsWith(`${logicalKeyPrefix}-`));

    assert.deepEqual(usage.map((row) => row.model), [6, 5, 4, 3, 2].map((i) => `${logicalKeyPrefix}-${i}`));
  } finally {
    await sql`DELETE FROM receipts WHERE logical_key LIKE ${`${logicalKeyPrefix}:%`}`;
  }
});
