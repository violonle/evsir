// Exercise the real queue callback and process shutdown: already sent model answers must settle
// before the DB closes, and the next process must recover using those receipts.
import { gate, Reply, stub, tag } from "./setup.ts";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { after, before, test } from "node:test";
import { sql, closeDb } from "@evsir/backend/db";
import { getBoss, stopBoss } from "@evsir/backend/jobs/queue";
import { upsertMaterial } from "@evsir/backend/content/materials";
import { PREFILTER_SYSTEM } from "@evsir/backend/editorial/writing";

const T = tag();
const SOURCE = `test-analyze-stop-${T}`;
type Step = "prefilter" | "score" | "structure" | "understand";
let active: {
  calls: Step[];
  scoreAsked: ReturnType<typeof gate<void>>;
  structureAsked: ReturnType<typeof gate<void>>;
  scoreAnswer: ReturnType<typeof gate<void>>;
  structureAnswer: ReturnType<typeof gate<void>>;
  writingAsked?: ReturnType<typeof gate<void>>;
  writingAnswer?: ReturnType<typeof gate<void>>;
  failScore: boolean;
};
const provider = await stub(async (_hit, request) => {
  const body = JSON.parse(request.body);
  const system = String(body.messages[0]?.content ?? "");
  const step: Step = system === PREFILTER_SYSTEM ? "prefilter" : system.includes("事件注意力评分器") ? "score"
    : system.includes("资料结构化助手") ? "structure" : "understand";
  active.calls.push(step);
  const count = active.calls.filter(s => s === step).length;
  if (step === "score" && count === 1) {
    active.scoreAsked.open(); await active.scoreAnswer.promise;
    if (active.failScore) return new Reply(503, { error: "temporary score outage" });
  }
  if (step === "structure" && count === 1) { active.structureAsked.open(); await active.structureAnswer.promise; }
  if (step === "understand" && active.writingAnswer) { active.writingAsked!.open(); await active.writingAnswer.promise; }
  const content = step === "prefilter" ? { label: "PASS", reason: "AI model release" }
    : step === "score" ? { importance: 90, novelty: 90, trend: 90, recency: 90 }
      : step === "structure" ? { category: "vehicle_news", tags: ["车型资讯"], subjects: ["byd"], fact: { title: "新车型发布" } }
        : { itemType: "vehicle_launch", authorRole: "principal", tags: ["车型资讯"], editorialJudgment: "新车型公布了价格和交付计划", titleZh: `新车型发布 ${T}`, summaryZh: "车企发布新车型并公布价格与交付计划。" };
  return { id: `stub-${active.calls.length}`, choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } };
});
const children = new Set<ReturnType<typeof spawn>>();

function worker(queue: string) {
  const script = `
    import { getBoss, stopBoss, shutdownSignal, QUEUES } from '@evsir/backend/jobs/queue';
    import { registerContentJobs } from '@evsir/backend/jobs/content';
    import { closeDb } from '@evsir/backend/db';
    QUEUES.analyze = process.env.TEST_ANALYZE_QUEUE;
    let stopping = false;
    process.on('SIGTERM', async () => {
      if (stopping) return;
      stopping = true;
      shutdownSignal.abort();
      process.send({ stopping: true });
      await stopBoss();
      await closeDb();
      process.disconnect();
    });
    await registerContentJobs(await getBoss(), 1);
    process.send({ ready: true });
  `;
  // The stub provider has no TPM limit, so the production 3.5s between-requests cooldown
  // (LLM_REQUEST_INTERVAL_MS) only stretches this test: the restarted chain makes 3-4 fresh
  // calls, i.e. 7-10.5s of pure cooldown on top of the 5s job polling and 4s handler pacing.
  const env = { ...process.env, TEST_ANALYZE_QUEUE: queue, MODEL_CALLS_ENABLED: "true", LLM_REQUEST_INTERVAL_MS: "0", ANALYZE_PACING_MS: "0", EVSIR_CREDENTIALS_DIR: "/nonexistent-test-credentials",
    PREFILTER_MODEL: "qwen3.7-flash", SCORE_MODEL: "glm-5.3-flash-selection", STRUCTURE_MODEL: "qwen3.8-flash", UNDERSTAND_MODEL: "glm-5.3-flash" };
  for (const name of ["DASHSCOPE_BASE_URL", "ZHIPU_BASE_URL", "DEEPSEEK_BASE_URL"]) (env as Record<string, string>)[name] = `${provider.url}/v1`;
  for (const name of ["DASHSCOPE_API_KEY", "ZHIPU_API_KEY", "DEEPSEEK_API_KEY"]) (env as Record<string, string>)[name] = "test-key";
  const child = spawn(process.execPath, ["--input-type=module", "-e", script], { cwd: process.cwd(), env, stdio: ["ignore", "pipe", "pipe", "ipc"] });
  children.add(child);
  const ready = gate();
  const stopping = gate();
  let stderr = "";
  child.stderr!.on("data", chunk => { stderr += chunk.toString(); });
  child.on("message", (message: any) => { if (message.ready) ready.open(); if (message.stopping) stopping.open(); });
  const done = new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", code => { children.delete(child); code === 0 ? resolve() : reject(new Error(`analysis worker exited ${code}: ${stderr}`)); });
  });
  return { child, ready: ready.promise, stopping: stopping.promise, done };
}
async function until(check: () => Promise<boolean>, label: string, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) { if (Date.now() > deadline) assert.fail(`timeout waiting for ${label}`); await delay(20); }
}

before(async () => {
  await sql`INSERT INTO sources (id,name,kind,tier,participation_mode,next_fetch_at)
    VALUES (${SOURCE},'Analysis shutdown','rss','T1','editorial','2100-01-01')`;
});
after(async () => {
  active?.scoreAnswer.open(); active?.structureAnswer.open(); active?.writingAnswer?.open();
  for (const child of children) child.kill("SIGTERM");
  await provider.close(); await stopBoss(); await closeDb();
});

test("SIGTERM during the final paid writing call still commits the complete analysis and publication", async () => {
  active = { calls: [], scoreAsked: gate(), structureAsked: gate(), scoreAnswer: gate(), structureAnswer: gate(), writingAsked: gate(), writingAnswer: gate(), failScore: false };
  active.scoreAnswer.open(); active.structureAnswer.open();
  const queue = `test.analyze-stop-${T}-final`;
  const boss = await getBoss();
  await boss.createQueue(queue, { policy: "short", retryLimit: 4, retryDelay: 1, expireInSeconds: 120 });
  const { articleId } = await upsertMaterial({ sourceId: SOURCE, url: `https://example.org/analyze-stop-${T}/final`, title: `Final model release ${T}`,
    bodyText: `A lab released a new AI model with benchmarks and prices. ${T} ` + "The release explains model capabilities and evaluation results. ".repeat(10),
    bodyStatus: "ok", language: "en", via: "fetch", publishedAt: new Date() });
  const jobId = await boss.send(queue, { articleId }, { singletonKey: articleId, retryDelay: 0, retryBackoff: false });
  const running = worker(queue);
  await Promise.race([Promise.all([running.ready, active.writingAsked!.promise]), running.done.then(() => assert.fail("worker exited before writing"))]);
  running.child.kill("SIGTERM"); await running.stopping;
  active.writingAnswer!.open(); await running.done;
  assert.deepEqual(active.calls.slice().sort(), ["prefilter", "score", "score", "structure", "understand"]);
  assert.equal((await sql`SELECT state FROM pgboss.job WHERE id=${jobId}`)[0]!.state, "completed");
  assert.equal((await sql`SELECT processing_state FROM articles WHERE id=${articleId}`)[0]!.processing_state, "analyzed");
  const [analysis] = await sql`SELECT selected,score,receipt_ids FROM analyses WHERE article_id=${articleId}`;
  assert.equal(analysis!.selected, true); assert.equal(analysis!.score, 90); assert.equal(analysis!.receipt_ids.length, 5);
  assert.equal((await sql`SELECT selected FROM publications WHERE article_id=${articleId}`)[0]!.selected, true);
  assert.equal((await sql`SELECT 1 FROM receipts WHERE subject=${`article:${articleId}@1`} AND status='completed'`).length, 5);
});

for (const failScore of [false, true]) test(`SIGTERM during ${failScore ? "failed" : "successful"} first score stops before the second score and leaves a retryable job`, async () => {
  active = { calls: [], scoreAsked: gate(), structureAsked: gate(), scoreAnswer: gate(), structureAnswer: gate(), failScore };
  // Only the first score is held in this scenario. Structure first runs after the restart,
  // so its gate must be open or the stub would hold that answer forever and the retry
  // job could never complete (calls would stop at structure with no understand).
  active.structureAnswer.open();
  const queue = `test.analyze-stop-${T}-${failScore}`;
  const boss = await getBoss();
  // Isolate this real pg-boss worker from articles queued by the other invariant tests.
  await boss.createQueue(queue, { policy: "short", retryLimit: 4, retryDelay: 1, expireInSeconds: 120 });
  const { articleId } = await upsertMaterial({ sourceId: SOURCE, url: `https://example.org/analyze-stop-${T}/${failScore}`, title: `A new model released ${T} ${failScore}`,
    bodyText: `A lab released a new AI model with benchmarks and prices. ${T} ${failScore} ` + "The release explains model capabilities and evaluation results. ".repeat(10),
    bodyStatus: "ok", language: "en", via: "fetch", publishedAt: new Date() });
  await sql`UPDATE articles SET processing_attempts=2,processing_error='prior temporary failure',processing_queued_at=now() WHERE id=${articleId}`;
  const jobId = await boss.send(queue, { articleId }, { singletonKey: articleId, retryDelay: 0, retryBackoff: false });
  const first = worker(queue);
  // Analysis is serialized (TPM limits): structure only starts after both scores, so while the
  // first score is held nothing else is in flight. SIGTERM must let that paid call settle, then
  // stop before the second score instead of starting new paid work during shutdown.
  await Promise.race([Promise.all([first.ready, active.scoreAsked.promise]), first.done.then(() => assert.fail("worker exited before the first score"))]);
  first.child.kill("SIGTERM"); await first.stopping;
  active.scoreAnswer.open();
  await until(async () => !!(await sql`SELECT 1 FROM receipts WHERE subject=${`article:${articleId}@1`} AND purpose='score_article' AND status IN ('received','failed')`)[0], "score receipt");
  await first.done;
  assert.deepEqual(active.calls.filter(s => s !== "prefilter"), ["score"], "no second score or structure starts during shutdown");
  const [article] = await sql`SELECT processing_state,processing_attempts,processing_error FROM articles WHERE id=${articleId}`;
  assert.deepEqual({ ...article }, { processing_state: "new", processing_attempts: 2, processing_error: "prior temporary failure" });
  assert.equal((await sql`SELECT 1 FROM analyses WHERE article_id=${articleId}`).length, 0, "an interrupted chain commits no terminal judgement");
  assert.equal((await sql`SELECT 1 FROM publications WHERE article_id=${articleId}`).length, 0);
  const receipts = await sql`SELECT purpose,status FROM receipts WHERE subject=${`article:${articleId}@1`} ORDER BY purpose`;
  assert.deepEqual(receipts.map(r => [r.purpose,r.status]), [["prefilter_article","received"],["score_article",failScore ? "failed" : "received"]]);
  assert.equal((await sql`SELECT state FROM pgboss.job WHERE id=${jobId}`)[0]!.state, "retry", "pg-boss owns restart recovery");
  // Pull the retry due immediately: whatever retry_delay/start_after the queue row carries
  // (queue options vs job options), the restarted worker must not sit out a backoff window.
  await sql`UPDATE pgboss.job SET start_after = now() WHERE id = ${jobId} AND state = 'retry'`;
  const restarted = worker(queue); await restarted.ready;
  // Worst legitimate restart latency: 5s polling interval + the serialized chain
  // (score/structure/understand against the stub; pacing and LLM cooldown are zeroed in
  // the worker env) before the job is marked completed, plus CI database overhead. 60s bounds that without masking a hang
  // (the per-test timeout is 120s and the first phase already consumed part of it).
  await Promise.race([
    until(async () => (await sql`SELECT state FROM pgboss.job WHERE id=${jobId}`)[0]?.state === "completed", "completed retry", 60_000),
    restarted.done.then(() => assert.fail(`restarted worker exited before completing the retry; calls=${active.calls.join(",")}`)),
  ]).catch(async (error) => {
    const [job] = await sql`SELECT state,retry_count,start_after,started_on FROM pgboss.job WHERE id=${jobId}`;
    throw new Error(`${error.message}; job=${JSON.stringify(job)} calls=${active.calls.join(",")}`);
  });
  restarted.child.kill("SIGTERM"); await restarted.done;
  assert.equal(active.calls.filter(s => s === "prefilter").length, 1);
  assert.equal(active.calls.filter(s => s === "structure").length, 1, "structure runs once, after the restart");
  assert.equal(active.calls.filter(s => s === "score").length, failScore ? 3 : 2, "two ordered successful scores, only a rejected request repeats");
  assert.equal(active.calls.filter(s => s === "understand").length, 1);
  const [result] = await sql`SELECT selected,score,receipt_ids FROM analyses WHERE article_id=${articleId}`;
  assert.equal(result!.selected, true); assert.equal(result!.score, 90); assert.equal(result!.receipt_ids.length, 5);
  assert.equal((await sql`SELECT processing_attempts FROM articles WHERE id=${articleId}`)[0]!.processing_attempts, 0);
});
