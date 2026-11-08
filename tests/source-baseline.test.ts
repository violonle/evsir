import { tag } from "./setup.ts";
import assert from "node:assert/strict";
import http from "node:http";
import { after, test } from "node:test";
import { config } from "@evsir/backend/config";
import { sql, closeDb } from "@evsir/backend/db";
import { stopBoss } from "@evsir/backend/jobs/queue";
import { collectSource } from "@evsir/backend/sources/collect";

const t = tag();
let posts = Array.from({ length: 100 }, (_, i) => `old-${i}`);
const server = http.createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(posts.map((p) => `<a class="post" href="https://example.com/${t}/${p}"><span>${p}</span></a>`).join(""));
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/list`;
const sourceId = `baseline-${t}`;
config.allowPrivateNetworkFetch = true;
await sql`INSERT INTO sources (id,name,kind,config,tier,participation_mode,next_fetch_at)
  VALUES (${sourceId},'baseline test','web_list',${sql.json({url,itemSelector:"a.post",_evsir2:{baselineListing:true}})},'T2','hot_signal','2100-01-01')`;
after(async () => { try { await sql`DELETE FROM articles WHERE source_id=${sourceId}`; await sql`DELETE FROM sources WHERE id=${sourceId}`; } finally { await new Promise<void>(r => server.close(() => r())); await stopBoss(); await closeDb(); } });

test("baseline skips old posts and drains new posts beyond one batch without losing them", async () => {
  const initial = await collectSource(sourceId);
  assert.equal(initial.status, "ok", initial.error ?? "initial collection failed");
  assert.equal(initial.created, 0);
  const repeated = await collectSource(sourceId);
  assert.equal(repeated.status, "ok", repeated.error ?? "repeat collection failed");
  assert.equal(repeated.created, 0);
  posts = [...Array.from({ length: 71 }, (_, i) => `new-${i}`), ...posts];
  const firstNew = await collectSource(sourceId);
  assert.equal(firstNew.status, "ok", firstNew.error ?? "incremental collection failed");
  assert.equal(firstNew.created, 60);
  assert.equal((await collectSource(sourceId)).created, 11);
  assert.equal((await collectSource(sourceId)).created, 0);
  const [row] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM articles WHERE source_id=${sourceId}`;
  assert.equal(row!.n, 71);
});

test("missing baseline fails closed instead of importing the whole historical listing", async () => {
  await sql`UPDATE sources SET cursor = ${sql.json({ initializedAt: new Date().toISOString() })} WHERE id=${sourceId}`;
  const result = await collectSource(sourceId);
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /baseline listing state is missing/);
});
