import "./setup.ts";
import assert from "node:assert/strict";
import http from "node:http";
import { after, test } from "node:test";
import { config } from "@evsir/backend/config";
import { sql, closeDb } from "@evsir/backend/db";
import { stopBoss } from "@evsir/backend/jobs/queue";
import { collectSource } from "@evsir/backend/sources/collect";
import { upsertMaterial } from "@evsir/backend/content/materials";
import { publishArticle } from "@evsir/backend/publication/publish";
import { buildApp } from "../apps/api/src/app.ts";

const body = "这是一条关于新能源汽车技术发布的完整正文，包含重要信息和具体细节。".repeat(16);
let showNew = false;
const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  if (req.url === "/list") res.end(`<a class="post" href="/old">旧动态</a>${showNew ? '<a class="post" href="/new">新能源汽车技术发布</a>' : ''}`);
  else res.end(`<html><head><title>新能源汽车技术发布</title></head><body><article><h1>新能源汽车技术发布</h1><p>${body}</p></article></body></html>`);
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const root = `http://127.0.0.1:${(server.address() as {port:number}).port}`;
config.allowPrivateNetworkFetch = true;
const app = await buildApp();
after(async () => { await app.close(); await new Promise<void>(resolve => server.close(() => resolve())); await stopBoss(); await closeDb(); });

test("social channel collects incrementally, filters sources, and renders the original post", async () => {
  await sql`INSERT INTO sources (id,name,kind,config,tier,participation_mode,tags,site_fulltext,next_fetch_at)
    VALUES ('weibo-1679013335','微博 · 李斌','web_list',${sql.json({url:`${root}/list`,itemSelector:'a.post',detail:{maxFetches:10},_evsir2:{baselineListing:true}})},'T2','editorial',${['社交媒体','微博']},true,'2100-01-01'),
           ('news-test','新闻测试','rss','{}','T2','editorial',${[]},false,'2100-01-01'),
           ('toutiao-6000372691','头条 · 测试车评','external',${sql.json({profileUrl:'https://www.toutiao.com/c/user/token/example_123/'})},'T2','editorial',${['社交媒体','今日头条']},false,'2100-01-01')`;
  assert.equal((await collectSource('weibo-1679013335')).created, 0);
  showNew = true;
  const collected = await collectSource('weibo-1679013335');
  assert.equal(collected.status, 'ok', collected.error ?? 'collect failed');
  assert.equal(collected.created, 1);
  assert.equal((await collectSource('weibo-1679013335')).created, 0);
  const [article] = await sql<{id:string;body_text:string;body_status:string}[]>`SELECT id,body_text,body_status FROM articles WHERE source_id='weibo-1679013335'`;
  assert.equal(article!.body_status, 'ok');
  assert.ok(article!.body_text.includes(body));
  const pictures = Array.from({length: 9}, (_, i) => ({kind:'image',url:`https://wx1.sinaimg.cn/middle/test-${i}.jpg`}));
  await sql`UPDATE articles SET media=${sql.json(pictures)} WHERE id=${article!.id}`;
  const ordinary = await upsertMaterial({ sourceId:'news-test',url:'https://example.com/news',title:'普通新闻',via:'fetch' });
  const x = await upsertMaterial({ sourceId:'news-test',url:'https://x.com/example/status/99123456789',title:'社交动态',bodyText:'社交正文',bodyStatus:'ok',via:'fetch',xPost:{tweetId:'99123456789',authorName:'Example',handle:'example',text:'社交正文'} });
  const tt = await upsertMaterial({sourceId:'toutiao-6000372691',url:'https://www.toutiao.com/w/123/',title:'头条动态',bodyText:'真实头条原文',bodyHtml:'<p>真实头条原文</p>',bodyStatus:'ok',media:[{kind:'image',url:'https://p3.toutiaoimg.com/a.jpg'}],via:'import'});
  for (const id of [article!.id, ordinary.articleId, x.articleId, tt.articleId]) {
    await sql`INSERT INTO analyses (article_id,input_revision,origin,relevance,publish_status,category,title_zh,summary_zh,score,selected) VALUES (${id},1,'rule','pass','published','vehicle_news','新能源汽车新闻','内容摘要',80,false)`;
    await publishArticle(id);
  }
  const pool = await app.inject({method:'GET',url:'/api/site/pool?channel=social'});
  assert.equal(pool.statusCode, 200, pool.body);
  const ids = JSON.parse(pool.body).items.map((item:{id:string}) => item.id);
  assert.ok(ids.includes(article!.id));
  const source = JSON.parse(pool.body).items.find((item:{id:string}) => item.id === article!.id).source;
  assert.equal(source.weibo.uid, '1679013335');
  assert.equal(source.weibo.name, '李斌');
  assert.equal(source.weibo.profileUrl, 'https://weibo.com/u/1679013335');
  assert.equal(source.weibo.avatarUrl, null);
  assert.ok(!ids.includes(ordinary.articleId));
  assert.ok(ids.includes(x.articleId));
  assert.ok(ids.includes(tt.articleId));
  const feed = JSON.parse(pool.body).items;
  assert.equal(feed.find((item:{id:string}) => item.id === article!.id).postText, article!.body_text);
  assert.equal(feed.find((item:{id:string}) => item.id === x.articleId).postText, '社交正文');
  const ttItem = feed.find((item:{id:string}) => item.id === tt.articleId);
  assert.equal(ttItem.postText, '真实头条原文');
  assert.equal(ttItem.source.toutiao.uid, '6000372691');
  assert.equal(ttItem.media.length, 1);
  const ttDetail = await app.inject({method:'GET',url:`/api/site/items/${tt.articleId}`});
  assert.ok(JSON.parse(ttDetail.body).body?.zh?.includes('真实头条原文'));
  assert.equal(feed.find((item:{id:string}) => item.id === article!.id).media.length, 9);
  assert.equal(feed.find((item:{id:string}) => item.id === ordinary.articleId), undefined);
  const search = await app.inject({method:'GET',url:'/api/site/pool?channel=social&q='+encodeURIComponent('新能源汽车')+'&tab=relevance'});
  assert.equal(search.statusCode, 200, search.body);
  assert.ok(JSON.parse(search.body).items.some((item:{id:string}) => item.id === article!.id));
  await sql`UPDATE sources SET icon_url='https://tvax1.sinaimg.cn/crop.test.jpg' WHERE id='weibo-1679013335'`;
  const detail = await app.inject({method:'GET',url:`/api/site/items/${article!.id}`});
  assert.equal(detail.statusCode, 200);
  assert.equal(JSON.parse(detail.body).source.weibo.uid, '1679013335');
  assert.equal(JSON.parse(detail.body).media.length, 9);
  assert.match(JSON.parse(detail.body).source.weibo.avatarUrl, /^\/api\/img-proxy\?/);
  assert.ok(JSON.parse(detail.body).body?.zh?.includes(body));
  await sql`UPDATE sources SET site_fulltext=false WHERE id='weibo-1679013335'`;
  await publishArticle(article!.id);
  const restricted = await app.inject({method:'GET',url:`/api/site/items/${article!.id}`});
  assert.equal(restricted.statusCode, 200);
  assert.ok(JSON.parse(restricted.body).body?.zh?.includes(body));
  assert.equal(JSON.parse(restricted.body).originalTitle, null);
  await sql`UPDATE publications SET visibility='summary-only' WHERE article_id=${article!.id}`;
  const withheld = await app.inject({method:'GET',url:`/api/site/items/${article!.id}`});
  assert.equal(JSON.parse(withheld.body).body, null);
});

test('social original title controls detail body and exposes source identity', async () => {
  await sql`INSERT INTO sources (id,name,kind,config,tier,participation_mode,tags,site_fulltext,icon_url)
    VALUES ('zhihu-stage-test-author-posts','知乎 · 测试作者 · 文章','rss','{}','T2','editorial',${['社交媒体','知乎']},true,'https://pic1.zhimg.com/example.jpg')`;
  const material = await upsertMaterial({ sourceId:'zhihu-stage-test-author-posts',url:'https://zhuanlan.zhihu.com/p/test-123',title:'源文章标题',bodyText:'真实正文的内容',bodyHtml:'<p>真实正文的内容</p>',bodyStatus:'ok',raw:{social:{originalTitle:'源文章标题'}},via:'import'});
  await sql`INSERT INTO analyses (article_id,input_revision,origin,relevance,publish_status,category,title_zh,summary_zh,score,selected) VALUES (${material.articleId},1,'rule','pass','published','vehicle_news','生成标题','文章摘要',80,false)`;
  await publishArticle(material.articleId);
  const response = await app.inject({method:'GET',url:`/api/site/items/${material.articleId}`});
  assert.equal(response.statusCode, 200);
  const detail = JSON.parse(response.body);
  assert.equal(detail.socialTitle, '源文章标题');
  assert.equal(detail.body, null);
  assert.equal(detail.source.social.uid, 'test-author');
  assert.equal(detail.source.social.profileUrl, 'https://www.zhihu.com/people/test-author');
  assert.match(detail.source.social.avatarUrl, /^\/api\/img-proxy\?/);
  const pool = JSON.parse((await app.inject({method:'GET',url:'/api/site/pool?channel=social'})).body);
  const card = pool.items.find((item:{id:string}) => item.id === material.articleId);
  assert.equal(card.socialTitle, '源文章标题');
  assert.equal(card.source.social.uid, 'test-author');
});
