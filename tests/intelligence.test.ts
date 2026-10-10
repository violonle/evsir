import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb, sql } from "@evsir/backend/db";
import { overrideFields } from "@evsir/backend/admin/content";
import { graphThreadsOverview } from "@evsir/backend/admin/graph-threads";
import { EntityGraphSchema, ThreadDetailSchema, TopicTrendSchema } from "@evsir/contracts/intelligence";
import { buildApp } from "../apps/api/src/app.ts";
import { seedEntities } from "@evsir/backend/intelligence/entities";
import { loadEntityGraph, listGraphEntities } from "@evsir/backend/intelligence/graph";
import { loadThread } from "@evsir/backend/intelligence/threads";
import { loadTrend } from "@evsir/backend/intelligence/trends";
import { upsertMaterial } from "@evsir/backend/content/materials";
import { publishArticle } from "@evsir/backend/publication/publish";
import { seedTopics } from "@evsir/backend/publication/topics";
import { tag } from "./setup.ts";

const RUN = tag();
const SOURCE = `test-intelligence-${RUN}`;
let articleId: string | null = null;
const app = await buildApp();

after(async () => {
  await app.close();
  if (articleId) {
    await sql`DELETE FROM audit_log WHERE subject = ${`content:${articleId}`}`;
    await sql`DELETE FROM articles WHERE id = ${articleId}`;
  }
  await sql`DELETE FROM sources WHERE id = ${SOURCE}`;
  await closeDb();
});

test("graph, topic thread and trend only expose released selected articles", async () => {
  await seedEntities();
  await seedTopics();
  await sql`INSERT INTO sources (id, name, kind, tier, participation_mode, next_fetch_at)
            VALUES (${SOURCE}, 'Test intelligence source', 'rss', 'T1', 'editorial', '2100-01-01')`;
  const material = await upsertMaterial({
    sourceId: SOURCE,
    url: `https://example.com/${RUN}`,
    title: `Intelligence article ${RUN}`,
    bodyText: `Electric vehicle battery supply ${RUN}`,
    bodyStatus: "ok",
    via: "fetch",
    publishedAt: new Date(),
  });
  articleId = material.articleId;
  await sql`INSERT INTO analyses (article_id, input_revision, origin, relevance, publish_status, category, tags, subjects, title_zh, summary_zh, score, selected)
            VALUES (${articleId}, 1, 'rule', 'pass', 'published', 'industry_economy', ${["新能源汽车"]}, ${["byd", "catl"]},
              ${`测试情报 ${RUN}`}, '测试图谱、脉络与趋势使用的公开摘要', 90, true)`;
  await publishArticle(articleId, { releasedAt: new Date(Date.now() - 60_000) });

  const graph = await loadEntityGraph("byd");
  assert.ok(graph);
  assert.ok(EntityGraphSchema.parse(graph));
  assert.ok(graph.entity.mentionCount >= 1);
  assert.ok(graph.evidence.some((evidence) => evidence.articleId === articleId));
  assert.ok(graph.relations.some((relation) => relation.entity.id === "catl" && relation.evidenceCount >= 1));
  assert.ok((await listGraphEntities()).some((entity) => entity.id === "byd"));

  const thread = await loadThread("byd");
  assert.ok(thread);
  assert.ok(ThreadDetailSchema.parse(thread));
  assert.equal(thread.signals[0]?.id, articleId);
  assert.equal(thread.thread.itemCount, 1);

  const trend = await loadTrend("byd");
  assert.ok(trend);
  assert.ok(TopicTrendSchema.parse(trend.trend));
  assert.ok(trend.trend.recentCount >= 1);
  assert.equal(trend.developments[0]?.latestArticleId, articleId);

  const graphResponse = await app.inject({ method: "GET", url: "/api/site/graph/entities/byd" });
  assert.equal(graphResponse.statusCode, 402, "the graph API is member-only for anonymous readers");
  const graphSearch = await app.inject({ method: "GET", url: "/api/site/graph/entities?q=BYD" });
  assert.equal(graphSearch.statusCode, 402);
  const threadResponse = await app.inject({ method: "GET", url: "/api/site/threads/byd" });
  assert.equal(threadResponse.statusCode, 402);
  const trendResponse = await app.inject({ method: "GET", url: "/api/site/trends/byd" });
  assert.equal(trendResponse.statusCode, 402);
  assert.equal((await app.inject({ method: "GET", url: "/api/site/graph/entities/bad_slug" })).statusCode, 402);
  assert.equal((await app.inject({ method: "GET", url: "/api/admin/graph-threads" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/api/admin/trends" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/api/admin/monitor/events" })).statusCode, 404);
  const adminOverview = await graphThreadsOverview({});
  assert.equal(adminOverview.stats.entityCount, 42);
  assert.ok(adminOverview.entities.some((entity) => entity.id === "byd"));

  await overrideFields(articleId, { fields: { tags: ["新能源汽车"] }, reason: "Remove test entity mentions", version: 0 }, "test");
  const correctedGraph = await loadEntityGraph("byd");
  assert.ok(!correctedGraph?.evidence.some((evidence) => evidence.articleId === articleId));
});
