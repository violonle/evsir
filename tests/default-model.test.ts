import "./model-test-setup.ts";
// The open-source default: one OpenAI-compatible model (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL) runs every
// step of the analysis, with no per-step configuration.
import { stub, tag } from "./setup.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeDb, sql } from "@evsir/backend/db";
import { upsertMaterial } from "@evsir/backend/content/materials";
import { analyzeArticle } from "@evsir/backend/editorial/analyze";
import { PREFILTER_SYSTEM } from "@evsir/backend/editorial/writing";
import { stopBoss } from "@evsir/backend/jobs/queue";

// Nothing chosen per step: every capability falls back to the `default` model.
for (const name of Object.keys(process.env)) if (/_MODEL$/.test(name) && name !== "LLM_MODEL" && name !== "EMBEDDING_MODEL") delete process.env[name];

const T = tag();
const SOURCE = `test-default-model-${T}`;
const seen: Array<{ model: string; system: string }> = [];
const provider = await stub((_hit, req) => {
  const body = JSON.parse(req.body) as { model: string; messages: Array<{ role: string; content: unknown }> };
  const system = body.messages[0]!.role === "system" ? String(body.messages[0]!.content) : "";
  const user = String(body.messages.at(-1)!.content);
  seen.push({ model: body.model, system });
  const content =
    system === PREFILTER_SYSTEM ? { label: "PASS", reason: "测试" }
    : system.includes("事件注意力评分器") ? { importance: 90, novelty: 90, trend: 90, recency: 90 }
    : system.includes("内容理解编辑") ? { itemType: "vehicle_launch", authorRole: "principal", tags: ["车型资讯"], editorialJudgment: "价格和交付安排已明确", titleZh: "一款新能源车型发布", summaryZh: "一款新能源车型正式发布。第二句补充价格。" }
    : system.includes("资料结构化助手") ? { category: "vehicle_news", tags: ["车型资讯"], subjects: [], fact: null }
    : user.includes("title_zh") ? "title_zh: 标题\nsummary_zh: 摘要。"
    : null;
  if (content === null) throw new Error("unexpected request");
  return { id: `stub-${seen.length}`, choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
});
Object.assign(process.env, { LLM_BASE_URL: `${provider.url}/v1`, LLM_API_KEY: "test-key", LLM_MODEL: "one-model", MODEL_CALLS_ENABLED: "true" });

before(async () => {
  await sql`INSERT INTO sources (id, name, kind, tier, participation_mode, next_fetch_at) VALUES (${SOURCE}, 'Test default model', 'rss', 'T1', 'editorial', '2100-01-01')`;
});
after(async () => {
  await provider.close();
  await stopBoss();
  await closeDb();
});

test("one model runs the prefilter, both scores, the writing and the structure", async () => {
  const { articleId } = await upsertMaterial({
    sourceId: SOURCE, url: `https://example.com/${T}`, title: `A new electric vehicle launch ${T}`, bodyText: `An automaker launched an electric vehicle with pricing and delivery details. ${T} `.repeat(6),
    bodyStatus: "ok", via: "fetch", publishedAt: new Date(),
  } as never);
  const res = await analyzeArticle(articleId);
  assert.equal(res!.output!.selected, true);
  assert.equal(res!.output!.titleZh, "一款新能源车型发布");
  assert.equal(seen.length, 5, "prefilter, two scores, understand, structure");
  assert.ok(seen.every((r) => r.model === "one-model"), "every request names the configured model");
  const services = await sql<{ service: string }[]>`SELECT DISTINCT service FROM receipts WHERE subject LIKE ${`article:${articleId}%`}`;
  assert.deepEqual(services.map((s) => s.service), ["llm"]);
});
