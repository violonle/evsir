import { graphTypes, type Focus, type Reading } from "./production-graph.ts";
import type { EvidencePackV2 } from "./pack.ts";
import type { GraphAnalysis } from "./graph-analysis.ts";
import { extractArticleBody } from "./wechat-html.ts";
import { cleanReaderMarkdown } from "./article.ts";

type Point = { label: string; value: number };
export type Slide = {
  kind: "cover" | "story" | "graph" | "bars";
  label: string;
  title: string;
  text: string;
  source: string;
  points?: Point[];
  center?: string;
  network?: Focus;
};

function plain(text: string) {
  return text.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\*?图源：.*$|^数据来源：.*$|^\|.*$/gm, "").replace(/^[#>+\s-]+/gm, "")
    .replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
}

function excerpt(text: string, limit: number) {
  if (text.length <= limit) return text;
  const head = text.slice(0, limit - 1);
  const end = Math.max(head.lastIndexOf("。"), head.lastIndexOf("！"), head.lastIndexOf("？"));
  return end > limit / 3 ? head.slice(0, end + 1) : head + "…";
}

export function graphSlide(focus:Focus):Slide {
  const {root,points,scope}=focus;
  const top=points[0];
  const count=root.mentionCount;
  const coverage=count ? Math.round(top.value/count*100) : 0;
  const second=points[1];
  const note=second ? `另有 ${second.value} 篇同时提到${second.label}。两组报道可能重叠。` : "";
  return {kind:"graph",label:"新闻图谱",title:root.name+"的报道关联",center:root.name,network:focus,points,
    text:`在提到${root.name}的 ${count} 篇精选报道中，${top.value} 篇也提到了${top.label}，占 ${coverage}%。${note}`,
    source:`EVSir · ${scope} · 同篇提及 / 篇 · ${new Date(focus.fetchedAt).toLocaleDateString("en-CA",{timeZone:"Asia/Shanghai"})}`};
}

export function graphSeries(focus:Focus, readings:Reading[]=[], analysis?:GraphAnalysis) {
  const {root,points}=focus;
  if(!points.length)throw Error("当前筛选没有返回该实体的关联，请切换分类或实体。");
  const main=graphSlide(focus);
  const title=root.name+"的新闻图谱";
  const lead=readings[0] ? excerpt(readings[0].summary,92) : main.text;
  const reference=readings.slice(0,2).map((r):Slide=>({kind:"story",label:"相关报道",title:r.title,
    text:excerpt(r.summary,150),source:"EVSir 精选 · "+r.source}));
  const slides:Slide[]=[
    {kind:"cover",label:"产业研究",title:analysis?.title || title,text:analysis?.summary || lead,source:main.source},
    main, ...(analysis ? analysis.cards.map((card):Slide=>({kind:"story",label:"产业解读",title:card.title,text:card.text,source:"EVSir · "+card.references.map(n=>readings[n-1].source).filter((v,i,a)=>a.indexOf(v)===i).join("、")})) : reference),
    {kind:"story",label:"跟踪线索",title:"最近一次共同出现在哪天？",text:points.slice(0,4).map(p=>
      new Date(p.latestAt).toLocaleDateString("en-CA",{timeZone:"Asia/Shanghai"})+"　"+p.label+" · "+graphTypes[p.type]).join("\n"),source:"EVSir · 按共同报道篇数排序"}
  ];
  const used=analysis ? [...new Set(analysis.cards.flatMap(c=>c.references))].map(n=>readings[n-1]) : readings.slice(0,2);
  return {topic:root.name,slides,caption:[analysis?.title || title,analysis?.summary || lead,main.text,...(analysis?.cards.map(c=>c.title+"\n"+c.text+"（"+c.references.map(n=>"报道"+n).join("、")+"）") || []),...used.map(r=>"报道"+(readings.indexOf(r)+1)+"｜"+r.source+"｜"+r.title+" "+r.url),"图中连线表示两者在同一篇精选报道中出现。","查看关联报道："+focus.url,"#EVSir #汽车产业"].join("\n\n"),fetchedAt:focus.fetchedAt};
}

export function seriesCharts(pack: EvidencePackV2): Slide[] {
  const slides: Slide[] = [];
  const focus=pack.graph.focus;
  if (focus?.points.length) slides.push(graphSlide(focus));
  const trend = pack.trends.find(t => t.name === pack.topic && t.dailyCounts.length === 14)
    ?? pack.trends.find(t => t.dailyCounts.length === 14);
  if (trend) {
    const days = trend.dailyCounts;
    const points = days.map(d => ({label:d.date.slice(5),value:d.count}));
    const sum = (p: Point[]) => p.reduce((s,d) => s+d.value,0);
    const before = sum(points.slice(0,7)), after = sum(points.slice(7));
    slides.push({kind:"bars", label:"关注度信号", title:trend.name+"的报道热度",
      text:`近 7 天精选报道 ${after} 条，前 7 天 ${before} 条，${before === after ? "两周持平" : (after > before ? "增加" : "减少") + Math.abs(after-before) + " 条"}。统计的是报道活跃度。`,
      source:`EVSir 精选 · ${days[0].date} 至 ${days[13].date}`,points});
  } else if (pack.evidence.length) {
    const dates = new Map<string,number>();
    for (const e of pack.evidence) if (e.date) dates.set(e.date,(dates.get(e.date) || 0)+1);
    const points = [...dates].sort().slice(-10).map(([d,value]) => ({label:d.slice(5),value}));
    if (points.length > 1) {
      const peak = points.reduce((a,b) => b.value > a.value ? b : a);
      slides.push({kind:"bars",label:"事件分布",title:pack.topic+"的报道节点",points,
        text:`图中 ${points.length} 个有报道的日期里，单日最多收录 ${peak.value} 个事件（${peak.label}）。按入选材料去重统计，仅展示有记录的日期。`,
        source:"EVSir · 本次选题样本 / 事件数"});
    }
  }
  if (!slides.some(s => s.kind === "bars") && pack.evidence.length === 1) {
    const reports = new Map<string,string>();
    for (const s of pack.evidence[0].sources) if(s.url) reports.set(s.url,s.name);
    const groups = new Map<string,number>();
    for (const name of reports.values()) groups.set(name,(groups.get(name) || 0)+1);
    if (groups.size > 1) {
      const points = [...groups].map(([label,value]) => ({label,value})).sort((a,b)=>b.value-a.value).slice(0,5);
      slides.push({kind:"bars",label:"信源分布",title:"哪些媒体在跟进？",points,
        text:`本次选题收录了 ${groups.size} 个信源的 ${reports.size} 篇报道。按报道链接去重，图中列出${groups.size > 5 ? "报道最多的五家" : "各家"}信源的篇数。`,
        source:"EVSir · 同一事件的报道篇数"});
    }
  }
  return slides;
}

export function buildSeries(pack: EvidencePackV2 | null, markdown = "") {
  const article = extractArticleBody(cleanReaderMarkdown(markdown));
  const title = markdown ? plain(article.title) : pack?.evidence[0]?.title || pack?.topic || "";
  const topic = pack?.topic || title;
  const stories: Slide[] = [];
  const charts = pack ? seriesCharts(pack) : [];
  if (markdown) {
    const parts = article.bodyMarkdown.split(/^## 剔除清单/m)[0].split(/^#{2,3}[ \t]+/m);
    for (const [index, part] of parts.entries()) {
      const lines = part.trim().split("\n");
      const heading = index ? plain(lines.shift() || "").replace(/^卡片\s*\d+\s*[｜|：:]?\s*/,"") : "核心判断";
      const text = plain(lines.join("\n"));
      if (text && heading) stories.push({kind:"story",label:"研究摘要",title:heading,text:excerpt(text,150),source:"EVSir · "+excerpt(topic,21)});
    }
    if (stories.length === 1) {
      const paras = article.bodyMarkdown.split(/\n{2,}/).map(plain).filter(t => t.length > 25);
      if (paras.length > 1) stories.splice(0,1,...paras.slice(0,4).map((t,i):Slide => ({
        kind:"story",label:"研究摘要",title:["核心判断","事实依据","产业影响","后续观察"][i],text:excerpt(t,150),source:"EVSir · "+excerpt(topic,21)
      })));
    }
  }
  if (pack && !markdown) {
    for (const e of pack.evidence.slice(0,4)) {
      const names = [...new Set(e.sources.map(s => s.name))];
      const source = names.slice(0,2).join("、")+(names.length>2 ? "等"+names.length+"家" : "");
      stories.push({kind:"story",label:"报道摘要",title:e.title,text:excerpt(e.summary || e.reason || e.title,155),
        source:"EVSir · "+source});
    }
  }
  if (pack && stories.length === 1 && pack.timeline.length > 1) {
    const rows = pack.timeline.filter(t => t.date && t.title).slice(-4).map(t=>t.date.slice(5)+"　"+t.title);
    if (rows.length > 1) stories.push({kind:"story",label:"事件脉络",title:"关键报道时间线",
      text:excerpt(rows.join("\n"),165),source:"EVSir · 按报道日期排列"});
  }
  if (!stories.length && !charts.length) throw Error("暂无可用报道，请换一个关键词或打开已有草稿。");
  const slides: Slide[] = [{kind:"cover",label:"产业观察",title,text:excerpt(stories[0]?.text || charts[0]?.text || "",95),source:"EVSir · 产业研究"},
    ...stories.slice(0,1), ...charts, ...stories.slice(1,6)];
  const caption = [title, ...slides.slice(1).map(s => s.kind === "story" ? excerpt(s.text,100) : s.text),
    pack?.graph.focus?.points.length ? "新闻图谱："+pack.graph.focus.url : "资料来源：EVSir（evsir.vip）", "#EVSir #汽车产业" + (topic.length < 18 ? " #"+topic.replace(/\s/g,"") : "")].join("\n\n");
  return {topic, slides, caption, fetchedAt:pack?.fetchedAt};
}
