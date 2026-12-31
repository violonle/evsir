import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createStudioHandlers } from "./src/studio-handlers.ts";
import { buildEditorialPrompt } from "./src/prompts.ts";
import { extractArticleBody, markdownToWechatBodyHtml } from "./src/wechat-html.ts";

test("旧稿真实标题与年份保留，半截图片语法照常预览", () => {
  const draft = extractArticleBody("## 备选标题\n1. 2027 年的行业\n# 最终推荐标题\n**标题**\n\n正文");
  assert.deepEqual(draft, {title:"标题", candidateTitles:["2027 年的行业"], bodyMarkdown:"正文"});
  assert.match(markdownToWechatBodyHtml("![图源"),/图源/);
});

test("产业研究与图文卡片采用各自的要求", () => {
  const opts = {topic:"智驾",thesis:"谁付费？",evidenceMarkdown:"报道"};
  const report = buildEditorialPrompt({...opts,column:"signal"});
  assert.match(report.user,/决策摘要/);
  assert.match(report.user,/谁付费/);
  assert.doesNotMatch(buildEditorialPrompt({...opts,column:"cards"}).user,/决策摘要|1800/);
});

test("预览不写稿，保存和重开都保留本地图表，移除后不再渲染", async t => {
  const dir = mkdtempSync(path.join(tmpdir(),"evsir-studio-"));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const handlers = createStudioHandlers(dir);
  const filename = "稿件.md";
  const target = path.join(dir,"output",filename);
  const data = "data:image/png;base64,"+readFileSync(new URL("./assets/logo-lockup.png",import.meta.url)).toString("base64");
  const {url} = handlers.importImage({data});
  const markdown = "# 标题\n\n甲\n\n![图源：EVSir]("+url+")\n*图源：EVSir*\n\n乙";
  writeFileSync(target,"旧稿");
  assert.ok((await handlers.renderDraft({filename,markdown,previewOnly:true})).fragmentHtml.includes(data));
  assert.equal(readFileSync(target,"utf8"),"旧稿");
  await handlers.renderDraft({filename,markdown});
  const reopened = await handlers.getDraft(filename);
  assert.equal(reopened?.images[0]?.url,url);
  assert.ok(reopened?.fragmentHtml.includes(data));
  assert.doesNotMatch((await handlers.renderDraft({filename,markdown:"# 标题\n\n甲\n\n乙"})).fragmentHtml,/图源/);
});

import { graphSlice, graphFocus, relatedReadings, type Network } from "./src/production-graph.ts";
import { buildSeries, graphSeries } from "./src/series.ts";
import { productionDaily, EvsirClient } from "./src/evsir-client.ts";
import type { EvidencePackV2 } from "./src/pack.ts";
import { graphAnalysisPrompt, parseGraphAnalysis } from "./src/graph-analysis.ts";
import { formatBriefMarkdown, normalizeBriefTitle } from "./src/brief.ts";

test("日报固定读取生产公开地址，拒绝错日、未发布和上游异常", async t => {
  const date="2026-12-16";
  let key=date,status=200;
  t.mock.method(globalThis,"fetch",async (url:string,init:RequestInit)=>{
    assert.equal(url,"https://evsir.vip/api/site/reports/daily/"+date);
    assert.equal(new Headers(init.headers).get("cookie"),null);
    return Response.json({key,kind:"daily",sections:[]},{status});
  });
  const other=new EvsirClient({baseUrl:"http://localhost:3000",cookie:"private"});
  assert.equal((await other.fetchDailyReport(date)).key,date);
  assert.equal((await productionDaily(date)).key,date);
  key="2026-12-15";
  await assert.rejects(productionDaily(date),/不匹配/);
  status=404;
  await assert.rejects(productionDaily(date),/尚未发布/);
  status=503;
  await assert.rejects(productionDaily(date),/503/);
});

test("话题图卡保留共现证据和两周口径，单事件支持信源及脉络卡",()=>{
  const pack = {
    topic:"甲车",evidence:[{title:"甲车上市",summary:"提供两款车型。",sources:[
      {name:"甲报",url:"a"},{name:"乙报",url:"b"},{name:"乙报",url:"b"}]}],
    graph:graphSlice(sampleNetwork(),"甲车","a"),
    timeline:[{date:"2026-12-10",title:"预告"},{date:"2026-12-12",title:"上市"}],
    trends:[{name:"甲车",dailyCounts:Array.from({length:14},(_,i)=>({date:"2026-12-"+(10+i),count:i<7?1:2}))}]
  } as unknown as EvidencePackV2;
  const series=buildSeries(pack);
  assert.equal(series.slides[0].kind,"cover");
  assert.equal(series.slides.find(s=>s.kind==="graph")?.points?.[0]?.value,8);
  assert.match(series.caption,/14 条，前 7 天 7 条/);
  pack.trends=[];
  assert.match(buildSeries(pack).caption,/2 个信源的 2 篇报道/);
  assert.ok(buildSeries(pack).slides.some(s=>s.label==="事件脉络"));
  const fromDraft=buildSeries(null,"## 备选标题\n1. 不应显示\n# 真标题\n\n正文\n\n![图源](https://example.com/image)");
  assert.doesNotMatch(fromDraft.caption,/不应显示|https/);
});

function sampleNetwork():Network {
  return {
    scope:"全部分类",url:"https://evsir.vip/api/site/graph/network?limit=all",fetchedAt:"2026-12-16T00:00:00Z",
    entities:["甲车","乙车","甲车","底盘"].map((name,i)=>({
      id:["a","b","c","d"][i],name,aliases:[],type:["company","company","product","technology"][i],
      mentionCount:[10,12,5,7][i],latestAt:"2026-12-14T00:00:00Z"
    })),
    relations:[["b","a",8],["a","d",4],["b","d",2],["c","d",1]].map(([a,b,n])=>({
      source:String(a),target:String(b),relationType:"co_mentioned",evidenceCount:Number(n),latestAt:"2026-12-14T00:00:00Z"
    }))
  };
}

test("生产图谱按 ID 区分同名实体，保留外围真实连线及报道出处",()=>{
  const net=sampleNetwork();
  const f=graphFocus(net,"甲车","a")!;
  assert.equal(f.links.length,1);
  assert.deepEqual(f.points.map(p=>p.value),[8,4]);
  assert.deepEqual(graphFocus(net,"甲车","c")?.points.map(p=>p.value),[1]);
  assert.equal(graphFocus(net,"甲"),null);
  const readings=relatedReadings(f,[{id:"1",title:"甲车与乙车",summary:"同场展示。"}, {id:"2",title:"乙车",summary:"发布新车。"}]);
  assert.equal(readings.length,1);
  const bundle=graphSeries(f,readings);
  assert.match(bundle.caption,/80%/);
  assert.match(bundle.caption,/evsir.vip\/items\/1/);
  assert.ok(bundle.slides.every(s=>s.text && s.title));
});

test("图谱解读要求有效信源，并把判断与出处带入图卡配文",()=>{
  const focus=graphFocus(sampleNetwork(),"甲车","a")!;
  const readings=relatedReadings(focus,[{id:"1",title:"甲车与乙车共同研发",summary:"甲车与乙车签署研发协议。",source:{name:"甲报"}},
    {id:"2",title:"甲车使用底盘",summary:"甲车搭载底盘。",source:{name:"乙报"}}]);
  const result=JSON.stringify({title:"合作走向量产",summary:"联合研发将影响平台配置。",cards:[
    {title:"合作关系",text:"甲报称双方签署研发协议。",references:[1]},
    {title:"产业影响",text:"底盘配置的后续量产进展值得观察。",references:[2]}]});
  assert.match(graphAnalysisPrompt(focus,readings)[0].content,/图谱的边只是同篇提及/);
  const analysis=parseGraphAnalysis(result,readings);
  const series=graphSeries(focus,readings,analysis);
  assert.equal(series.slides[0].title,"合作走向量产");
  assert.ok(series.slides.some(s=>s.text.includes("签署研发协议")));
  assert.match(series.caption,/甲报.*evsir.vip\/items\/1/);
  assert.throws(()=>parseGraphAnalysis(result.replace('"references":[1]','"references":[9]'),readings),/报道引用/);
});

test("图谱解读通过模型使用关联报道，模型结果和链接进入图卡",async t=>{
  const dir=mkdtempSync(path.join(tmpdir(),"evsir-analysis-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  writeFileSync(path.join(dir,".env"),"LLM_API_KEY=test\nLLM_API_BASE_URL=http://model.test/v1\n");
  const net=sampleNetwork();
  t.mock.method(globalThis,"fetch",async (url:any,init?:RequestInit)=>{
    const address=String(url);
    if(address.includes("/graph/network"))return Response.json(net);
    if(address.includes("/api/v1/items"))return Response.json({items:[{id:"article-1",title:"甲车与乙车研发",summary:"甲车与乙车签署研发协议。",source:{name:"甲报"}}]});
    if(address.includes("model.test")){
      const req=JSON.parse(String(init?.body));
      assert.match(req.messages[1].content,/甲车与乙车签署研发协议/);
      return Response.json({choices:[{message:{content:JSON.stringify({title:"研发合作",summary:"双方启动联合研发。",cards:[{title:"关系",text:"双方签署研发协议。",references:[1]},{title:"观察",text:"关注研发落地。",references:[1]}]})}}]});
    }
    throw Error("unexpected request "+address);
  });
  const result=await createStudioHandlers(dir).series({graphOnly:true,entityId:"a"});
  assert.equal(result.slides[0].title,"研发合作");
  assert.match(result.caption,/evsir.vip\/items\/article-1/);
});

test("日报新旧草稿统一标题并关联当天报道配图",async t=>{
  const dir=mkdtempSync(path.join(tmpdir(),"evsir-daily-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const handlers=createStudioHandlers(dir);
  const name="2026-12-16-brief-v2.md";
  const old="# EVSir 日报简报｜2026-12-16\n\nEVSir 日报 · 2026-12-16\n导语\n\n## 扫读\n\n报道甲";
  writeFileSync(path.join(dir,"output",name),old);
  writeFileSync(path.join(dir,"output",name.replace('.md','-prompt.txt')),"查看原文：https://evsir.vip/items/b");
  const report={kind:"daily",key:"2026-12-16",sections:[{items:[
    {itemId:"a",title:"报道甲",sourceName:"甲报",sourceUrl:"https://source.test/a",thumbnail:{kind:"image",url:"/api/img-proxy?a=1"}},
    {itemId:"b",title:"报道乙",sourceName:"乙报",thumbnail:{kind:"image",url:"/api/img-proxy?b=1"}},
    {itemId:"c",title:"无关报道",thumbnail:{kind:"image",url:"/api/img-proxy?c=1"}}]}]};
  t.mock.method(globalThis,"fetch",async()=>Response.json(report));
  const draft=await handlers.getDraft(name);
  assert.equal(draft?.title,"EVSir 日报 | 2026-12-16");
  assert.doesNotMatch(draft!.markdown,/EVSir 日报 ·/);
  assert.deepEqual(draft!.images.map(i=>i.title),["报道甲","报道乙"]);
  assert.equal(draft!.images[0].url,"https://evsir.vip/api/img-proxy?a=1");
  assert.ok("sourceUrl" in draft!.images[0]);
  assert.equal(draft!.images[0].sourceUrl,"https://source.test/a");
  assert.equal(readFileSync(path.join(dir,"output",name),"utf8"),old);
  assert.equal(normalizeBriefTitle("# 自定义标题\n\n正文","2026-12-16"),"# 自定义标题\n\n正文");
  assert.match(formatBriefMarkdown({date:"2026-12-16",leadTitle:"导语",leadParagraph:"内容",totalItems:0,must:[],scan:[],dropped:[]}),/^# EVSir 日报 \| 2026-12-16\n/);
});
