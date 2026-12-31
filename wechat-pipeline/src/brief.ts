// 日报简报：对 EVSir 日报做解构再加工（过滤弱相关、去重、分级），不凭空生成。
// AI 只负责必读条目的「为何重要 + 信号研判」解构，且只能用日报原文与证据包事实。

export interface BriefItem {
itemId: string;
title: string;
summary: string;
sourceName: string;
section: string;
storyPublicId?: string;
publishedAt?: string;
score: number;
scoreReasons: string[];
tier: "must" | "scan" | "drop";
dropReason?: string;
siteUrl: string;
imageUrl?: string;
}

export interface DailyBrief {
date: string;
leadTitle: string;
leadParagraph: string;
totalItems: number;
must: BriefItem[];
scan: BriefItem[];
dropped: BriefItem[];
}

// 板块与汽车产业的相关性权重：数码/AI 板块默认降权，除非命中趋势/热点交叉信号
const SECTION_WEIGHT: Record<string, number> = {
"产业与市场": 30,
"车型与企业": 24,
"智能汽车": 22,
"数码与科技": 8,
"AI 与算力": 8,
"快讯": 6,
};

function titleSimilarity(a: string, b: string): number {
const grams = (s: string) => {
const set = new Set<string>();
const clean = s.replace(/[\s，。、：；！？·\-—|]/g, "");
for (let i = 0; i < clean.length - 1; i++) set.add(clean.slice(i, i + 2));
return set;
};
const ga = grams(a);
const gb = grams(b);
if (!ga.size ||!gb.size) return 0;
let hit = 0;
for (const g of ga) if (gb.has(g)) hit++;
return hit / Math.min(ga.size, gb.size);
}

/** 日报条目配图（thumbnail，2026-12-13 实测 12/16 有图；1x1 gif 占位过滤） */
export function briefImageUrl(it: any, baseUrl: string): string | undefined {
const t = it.thumbnail;
if (!t || (t.kind && t.kind !== "image")) return undefined;
let url = String(t.url ?? "").trim();
if (!url || url.startsWith("data:")) return undefined;
if (typeof t.width === "number" && typeof t.height === "number" && t.width <= 32 && t.height <= 32) return undefined;
if (url.startsWith("/")) url = `${baseUrl.replace(/\/+$/, "")}${url}`;
return /^https?:\/\//.test(url) ? url : undefined;
}

export function buildDailyBrief(input: {
report: any;
baseUrl: string;
hotStoryIds: Set<string>;
trendNames: string[];
hotTopicNames: string[];
mustCount?: number;
scanCount?: number;
}): DailyBrief {
const { report, baseUrl, hotStoryIds, trendNames, hotTopicNames} = input;
const mustCount = input.mustCount?? 6;
const scanCount = input.scanCount?? 10;

const highlightIds = new Set<string>((report.highlights?? []).map((h: any) => String(h.itemId)));

const items: BriefItem[] = [];
for (const sec of report.sections?? []) {
const section = String(sec.label?? sec.title?? "未分类");
for (const it of sec.items?? []) {
const reasons: string[] = [];
let score = SECTION_WEIGHT[section]?? 12;
reasons.push(`板块「${section}」+${score}`);

if (highlightIds.has(String(it.itemId))) {
score += 25;
reasons.push("日报 highlights +25");
}
if (it.storyPublicId && hotStoryIds.has(String(it.storyPublicId))) {
score += 20;
reasons.push("进入热点聚合 +20");
}
if (it.firstParty || it.role === "官方") {
score += 15;
reasons.push("一手/官方信源 +15");
}
const hay = `${it.title?? ""} ${it.summary?? ""}`;
let crossBonus = 0;
for (const name of [...trendNames,...hotTopicNames]) {
if (name && hay.includes(name)) crossBonus += 10;
}
if (crossBonus > 0) {
crossBonus = Math.min(crossBonus, 20);
score += crossBonus;
reasons.push(`命中趋势/活跃话题 +${crossBonus}`);
}
// 数据密度：带具体数字的条目更值得解构
const digitCount = (String(it.summary?? "").match(/\d+(\.\d+)?(%|万|亿|辆|座|元|美元|km|公里)?/g)?? []).length;
if (digitCount >= 3) {
score += 6;
reasons.push("数据密度高 +6");
}
if (!it.summary) {
score -= 10;
reasons.push("无摘要 -10");
}
// 弱相关闸门：民航/6G/闪存等泛科技条目即使进了 highlights，
// 没有趋势/热点交叉信号也不许冲进必读——简报只留汽车产业信号。
const WEAK = /民航|低空飞行|6G|闪存|等离子体|冷板|星地互联|氧化镓|扩散模型/;
if (WEAK.test(hay) && crossBonus === 0) {
score -= 22;
reasons.push("弱相关闸门 -22");
}
if ((SECTION_WEIGHT[section] ?? 12) <= 8 && crossBonus === 0) {
score = Math.min(score, 30);
reasons.push("弱相关板块封顶 30");
}

items.push({
itemId: String(it.itemId),
title: String(it.title?? ""),
summary: String(it.summary?? ""),
sourceName: String(it.sourceName?? ""),
section,
storyPublicId: it.storyPublicId? String(it.storyPublicId): undefined,
publishedAt: it.publishedAt,
score,
scoreReasons: reasons,
tier: "drop",
siteUrl: `${baseUrl}/items/${it.itemId}`,
imageUrl: briefImageUrl(it, baseUrl),
});
}
}

// 同事件去重：storyPublicId 相同或标题高度相似，只留高分一条
const sorted = items.sort((a, b) => b.score - a.score);
const kept: BriefItem[] = [];
const dropped: BriefItem[] = [];
for (const item of sorted) {
const dup = kept.find(
(k) =>
(item.storyPublicId && k.storyPublicId === item.storyPublicId) ||
titleSimilarity(k.title, item.title) > 0.45,
);
if (dup) {
item.tier = "drop";
item.dropReason = `与「${dup.title}」同事件重复，合并保留高分条`;
dropped.push(item);
} else {
kept.push(item);
}
}

const must = kept.slice(0, mustCount);
const scan = kept.slice(mustCount, mustCount + scanCount);
const rest = kept.slice(mustCount + scanCount);
must.forEach((i) => (i.tier = "must"));
scan.forEach((i) => (i.tier = "scan"));
for (const i of rest) {
i.tier = "drop";
i.dropReason =
(SECTION_WEIGHT[i.section]?? 12) <= 8
? `「${i.section}」板块与汽车产业关联弱，且未命中趋势/热点交叉信号`
: "重要性评分靠后，简报篇幅外";
dropped.push(i);
}

return {
date: String(report.key?? report.date?? ""),
leadTitle: String(report.lead?.title?? report.title?? ""),
leadParagraph: String(report.lead?.leadParagraph?? ""),
totalItems: items.length,
must,
scan,
dropped: dropped.sort((a, b) => b.score - a.score),
};
}

export function buildBriefPrompt(brief: DailyBrief): { system: string; user: string} {
const system =
"你是 EVSir（evsir.vip）的日报简报主编。你的工作是解构再加工，不是创作：只能使用下方日报原文的事实与数字，严禁补充原文没有的信息、数字或背景。";
const mustBlock = brief.must
.map(
(i, idx) =>
`${i.title}（${i.sourceName}｜${i.section}）\n原文摘要：${i.summary}\n回链：${i.siteUrl}`,
)
.join("\n\n");
const user = [
`请把下方 ${brief.date} EVSir 日报的必读条目解构成简报正文。`,
``,
`${brief.leadTitle}——${brief.leadParagraph}`,
``,
mustBlock,
``,
``,
`1. 开头一句话定调（不超过 60 字），只用定调段的事实。`,
`2. 每条必读做完整解构（180~260 字，不许一句话带过）：**标题**（可改写但不得改变事实）；核心事实（2~3 句，必须带原文具体数字与主体动作）；为何重要（2 句，点明它改变了什么格局/成本/节奏，必须能从原文事实推出）；信号研判（1~2 句，回答「这对行业意味着什么、接下来盯什么」，禁止空洞套话）。`,
`3. 严禁出现「首先、其次、综上所述、值得注意的是、不难看出」等 AI 八股过渡词。`,
`4. 每条末尾保留回链行：查看原文：<回链>。`,
`5. 正文禁止出现 [E数字] 编号与「证据包、交叉分」等内部术语，引用行文自然交代信源。`,
`6. 全文按必读条数计约 1200~1800 字，手机端短段落；加长只靠原文事实展开，严禁注水重复与编造。`,
].join("\n");
return { system, user};
}

export function formatBriefMarkdown(brief: DailyBrief, aiBody?: string): string {
const lines: string[] = [
`# EVSir 日报 | ${brief.date}`,
``,
`${brief.leadTitle}——${brief.leadParagraph}`,
``,
];

if (aiBody) {
lines.push(`## 必读解构`, ``, aiBody.trim(), ``);
} else {
lines.push(`## 今日必读`, ``);
brief.must.forEach((i, idx) => {
lines.push(`### ${idx + 1}. ${i.title}（${i.sourceName}｜${i.section}）`);
lines.push(`- 核心事实：${i.summary}`);
lines.push(`- 查看原文：${i.siteUrl}`, ``);
});
}

lines.push(`## 扫读（一句话）`, ``);
for (const i of brief.scan) {
const oneLiner = i.summary? i.summary.split(/[。；]/)[0] + "。": i.title;
lines.push(`- **${i.title}**（${i.sourceName}）：${oneLiner} [原文](${i.siteUrl})`);
}
lines.push(``);
return lines.join("\n");
}

export function normalizeBriefTitle(markdown:string,date:string):string {
  return markdown.replace(/^# EVSir 日报(?:简报)?\s*[｜|·]\s*\d{4}-\d{2}-\d{2}[ \t]*$/m,`# EVSir 日报 | ${date}`)
    .replace(/^(# EVSir 日报 \| \d{4}-\d{2}-\d{2}\s*\n)\s*EVSir 日报\s*[·｜|]\s*\d{4}-\d{2}-\d{2}\s*\n/m,"$1\n");
}

export function briefImagesFromReport(report:any, ids:string[], draftText="") {
  const wanted=new Set(ids);
  const images: {url:string;sourceName:string;sourceUrl:string;title:string;evidenceId:string}[]=[];
  for(const section of report.sections || []) for(const item of section.items || []) {
    const id=String(item.itemId || ""), title=String(item.title || "");
    if(!id || (!wanted.has(id) && !(title && draftText.includes(title)) && !draftText.includes(`/items/${id}`)))continue;
    const url=briefImageUrl(item,"https://evsir.vip");
    if(url && !images.some(img=>img.url===url))images.push({url,sourceName:String(item.sourceName || "EVSir"),
      sourceUrl:String(item.sourceUrl || `https://evsir.vip/items/${id}`),title,evidenceId:id});
  }
  return images;
}

