import './setup.ts';
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, test } from 'node:test';
import { sql, closeDb } from '@evsir/backend/db';
import { stopBoss } from '@evsir/backend/jobs/queue';
import { collectSource } from '@evsir/backend/sources/collect';
const uid = '5b1f8a5a4eacab255a1ec74f';
const old = '68181b52000000000303a13d';
const fresh = '69f18fc3000000001f006daf';
const token = 'testAccessToken123=';
let ids = [old]; let failDetail = false; let busyProfile = false; let noteToken = token;
const server = http.createServer(async (req, res) => {
  let s=''; for await (const part of req) s+=part;
  const body = JSON.parse(s); res.setHeader('content-type','application/json');
  if (req.headers.authorization !== 'Bearer test-local-token') { res.writeHead(401).end('{}'); return; }
  if (req.url === '/api/v1/user/profile' && busyProfile) { res.writeHead(503,{'x-xhs-gateway-busy':'1'}).end('{}'); return; }
  if (req.url === '/api/v1/user/profile') return res.end(JSON.stringify({success:true,data:{data:{userBasicInfo:{imageb:'https://sns-avatar-qc.xhscdn.com/a.jpg'},feeds:ids.map(id=>({id,xsecToken:noteToken,noteCard:{displayTitle:'标题',user:{userId:uid,nickname:'测试'}}}))}}}));
  if (req.url === '/api/v1/feeds/detail') {
    if (failDetail) { res.writeHead(500).end('{}'); return; }
    return res.end(JSON.stringify({success:true,data:{data:{note:{noteId:body.feed_id,title:'真实标题',desc:'正文内容',time:1794000000000,user:{userId:uid},imageList:[{urlDefault:'http://sns-webpic-qc.xhscdn.com/a.jpg'}]}}}}));
  }
  res.writeHead(404).end('{}');
});
await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
process.env.XHS_MCP_URL=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
process.env.XHS_MCP_AUTH_TOKEN='test-local-token';
process.env.XHS_MCP_PROFILE_TOKENS=JSON.stringify({[uid]:token});
const sid = `xhs-stage-${uid}`;
await sql`INSERT INTO sources(id,name,kind,config,tier,participation_mode,tags,enabled) VALUES (${sid},'小红书 · 测试','json_list',${sql.json({adapter:'xhs_mcp',xhsUserId:uid,xhsDisplayId:'123',_evsir2:{baselineListing:true}})},'T2','editorial',${['社交媒体','小红书']},false)`;
after(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));await stopBoss();await closeDb();});
test('profile establishes baseline, imports new notes, deduplicates and preserves cursor on failure', async()=>{
 const first=await collectSource(sid,{force:true}); assert.equal(first.status,'ok',first.error??''); assert.equal(first.created,0); assert.equal(first.found,1);
 busyProfile=true; const busy=await collectSource(sid,{force:true});assert.equal(busy.status,'skipped');const [healthy]=await sql<{fail_count:number;health:string}[]>`SELECT fail_count,health FROM sources WHERE id=${sid}`;assert.equal(healthy!.fail_count,0);assert.equal(healthy!.health,'ok');busyProfile=false;
 ids=[fresh,old]; failDetail=true; const failed=await collectSource(sid,{force:true}); assert.equal(failed.status,'failed');
 const [before]=await sql<{cursor:{baselineSeen:string[]}}[]>`SELECT cursor FROM sources WHERE id=${sid}`; assert.deepEqual(before!.cursor.baselineSeen,[`xhs:${old}`]);
 failDetail=false; const second=await collectSource(sid,{force:true}); assert.equal(second.status,'ok',second.error??'');assert.equal(second.created,1);
 const [row]=await sql<{identity_key:string;raw:{social:{originalTitle:string}};body_text:string;media:unknown[]}[]>`SELECT identity_key,raw,body_text,media FROM articles WHERE source_id=${sid}`;
 assert.equal(row!.identity_key,`xhs:${fresh}`);assert.equal(row!.raw.social.originalTitle,'真实标题');assert.equal(row!.body_text,'正文内容');assert.equal(row!.media.length,1);assert.equal((row!.media[0] as {url:string}).url,'https://sns-webpic-qc.xhscdn.com/a.jpg');
 noteToken = "differentToken12345="; assert.equal((await collectSource(sid,{force:true})).created,0);
});

test('public projection keeps original title and profile while honoring summary-only rights', async()=>{
 const [article] = await sql<{id:string}[]>`SELECT id FROM articles WHERE source_id=${sid} LIMIT 1`;
 assert.ok(article);
 await sql`INSERT INTO publications(article_id,visibility,eligible,title,summary,source_id,channel,url,published_at,discovered_at,timeline_at,sort_at,body_mode) SELECT id,'public',true,title,excerpt,source_id,'news',url,published_at,discovered_at,timeline_at,timeline_at,'summary' FROM articles WHERE id=${article.id}`;
 const {buildApp}=await import('../apps/api/src/app.ts'); const app=await buildApp();
 try {
  const detail=await app.inject({method:'GET',url:`/api/site/items/${article.id}`}); assert.equal(detail.statusCode,200); const d=JSON.parse(detail.body);
  assert.equal(d.socialTitle,'真实标题');assert.equal(d.source.social.uid,'123');assert.equal(d.source.social.profileUrl,`https://www.xiaohongshu.com/user/profile/${uid}`);assert.equal(d.body,null);assert.equal(d.media.length,1);
  const pool=JSON.parse((await app.inject({method:'GET',url:'/api/site/pool?channel=social'})).body); const card=pool.items.find((item:{id:string})=>item.id===article.id);
  assert.equal(card.socialTitle,'真实标题');assert.equal(card.source.social.uid,'123');assert.equal(card.postText,null);
 } finally { await app.close(); }
});
