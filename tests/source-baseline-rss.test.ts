import { tag } from './setup.ts';
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, test } from 'node:test';
import { config } from '@evsir/backend/config';
import { sql, closeDb } from '@evsir/backend/db';
import { stopBoss } from '@evsir/backend/jobs/queue';
import { collectSource } from '@evsir/backend/sources/collect';
import { fetchRss } from '@evsir/backend/sources/rss';
const t = tag();
let posts = ['old-a', 'old-b'];
const server = http.createServer((_req, res) => {
  res.writeHead(200, {'content-type': 'application/rss+xml'});
  res.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>test</title><image><url>https://pic1.zhimg.com/avatar.jpg</url></image>${posts.map(p => `<item><title>${p}</title><link>https://example.com/${t}/${p}</link></item>`).join('')}</channel></rss>`);
});
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${(server.address() as {port: number}).port}/rss`;
const sourceId = `baseline-rss-${t}`;
config.allowPrivateNetworkFetch = true;
await sql`INSERT INTO sources(id,name,kind,config,tier,participation_mode,next_fetch_at) VALUES (${sourceId},'test','rss',${sql.json({feedUrl:url,_evsir2:{baselineListing:true}})},'T2','hot_signal','2100-01-01')`;
after(async () => {try {await sql`DELETE FROM articles WHERE source_id=${sourceId}`;await sql`DELETE FROM sources WHERE id=${sourceId}`;} finally {await new Promise<void>(resolve=>server.close(()=>resolve()));await stopBoss();await closeDb();}});
test('RSS baseline skips history, imports only newly appearing posts, and fails closed when lost', async () => {
  const first = await collectSource(sourceId);
  assert.equal(first.status,'ok',first.error ?? 'initial collection failed');assert.equal(first.created,0);
  posts = ['new-a', ...posts];
  const next = await collectSource(sourceId);
  assert.equal(next.status,'ok',next.error ?? 'incremental collection failed');assert.equal(next.created,1);
  assert.equal((await collectSource(sourceId)).created,0);
  await sql`UPDATE sources SET cursor=${sql.json({initializedAt:new Date().toISOString()})} WHERE id=${sourceId}`;
  const missing = await collectSource(sourceId);
  assert.equal(missing.status,'failed');assert.match(missing.error??'',/baseline listing state is missing/);
});


test('Zhihu RSS preserves source title and author avatar only for allowed image hosts', async () => {
  const source = {id:'zhihu-stage-test-posts', name:'知乎 · test', kind:'rss' as const, config:{feedUrl:url}, tier:'T2', participation_mode:'editorial' as const, first_party:false, interval_minutes:60, enabled:true, cursor:null, fail_count:0};
  const result = await fetchRss(source);
  assert.equal(result.profileImage, 'https://pic1.zhimg.com/avatar.jpg');
  assert.equal((result.candidates[0]?.raw as {social?:{originalTitle?:string}}).social?.originalTitle, posts[0]);
  const other = await fetchRss({...source, id:'xueqiu-stage-123-original'});
  assert.equal(other.profileImage, null);
  assert.equal((other.candidates[0]?.raw as {social?:unknown}).social, undefined);
});
