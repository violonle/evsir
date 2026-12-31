import { graphSlice, type Focus } from "./production-graph.ts";
// 证据包 v2：30 天时间线 + 同事件合并 + 证据编号 + 数据/引语抽取 + 图谱清洗 + 反差候选
// 绕开 v1/items 只有 24h/7d 窗口的限制：stories 脉络 + 日报逐日回溯 + pool 分页补齐。
// 字段形状 2026-12-13 线上实测：story 详情为扁平结构（developments/timeline），
// 日报 sections[].items[] 含 storyPublicId，pool 每页 40 条含 total/pageCount。

import { shanghaiToday } from "./workflow.ts";
import type { EvsirClient } from "./evsir-client.ts";

export interface EvidenceSource {
  name: string;
  date: string;
  score: number | null;
  url: string;
}

export interface EvidenceImage {
  url: string; // 绝对 URL（evsir.vip img-proxy 签名链接，渲染时抓取转 base64 内嵌）
  evidenceId: string;
  sourceName: string;
  sourceUrl: string; // 原报道回链（evsir.vip 条目页）
  title: string;
  width: number | null;
  height: number | null;
}

export interface EvidenceItem {
  id: string; // E1..En，成稿引用必须标号
  title: string;
  summary: string;
  reason: string;
  date: string; // 最早报道日期 YYYY-MM-DD
  score: number | null; // 组内最高评分
  storyPublicId: string | null;
  sources: EvidenceSource[];
  images: EvidenceImage[]; // 信源配图（pool media / 日报 thumbnail 摘取）
  origins: string[]; // v1 / pool / daily / story
}

export interface TimelineEntry {
  date: string;
  title: string;
  source: string;
  evidenceId: string | null;
}

export interface KeyNumber {
  value: string; // 如 4,346座 / 43.5%
  context: string;
  evidenceId: string;
}

export interface KeyQuote {
  quote: string;
  evidenceId: string;
}

export interface ContrastCandidate {
  evidenceId: string;
  title: string;
  diffs: string[];
}

export interface EvidencePackV2 {
  version: 2;
  fetchedAt: string;
  baseUrl: string;
  topic: string;
  keywords: string[];
  days: number;
  trends: { name: string; recentCount: number; direction: string; dailyCounts: { date: string; count: number }[] }[];
  evidence: EvidenceItem[];
  timeline: TimelineEntry[];
  keyNumbers: KeyNumber[];
  keyQuotes: KeyQuote[];
  contrasts: ContrastCandidate[];
  images: EvidenceImage[]; // 全包信源配图清单（去重，供主理人勾选插入）
  graph: {
    focus?: Focus | null;
    nodes: { name: string; type: string; mentionCount: number }[];
    edges: { source: string; target: string; evidenceCount: number; latestAt: string }[];
  };
  stats: { rawItems: number; mergedEvents: number; dailyDaysScanned: number; dailyMatched: number; poolPages: number };
}

/** 标题相似度（bigram 重叠），与 brief.ts 同口径 */
export function titleSimilarity(a: string, b: string): number {
  const grams = (s: string) => {
    const set = new Set<string>();
    const clean = s.replace(/[\s，。、：；！？·\-—|]/g, "");
    for (let i = 0; i < clean.length - 1; i++) set.add(clean.slice(i, i + 2));
    return set;
  };
  const ga = grams(a);
  const gb = grams(b);
  if (!ga.size || !gb.size) return 0;
  let hit = 0;
  for (const g of ga) if (gb.has(g)) hit++;
  return hit / Math.min(ga.size, gb.size);
}

interface RawItem {
  key: string;
  title: string;
  summary: string;
  reason: string;
  sourceName: string;
  date: string;
  score: number | null;
  url: string;
  storyPublicId: string | null;
  origin: string;
  images: { url: string; width: number | null; height: number | null }[];
}

/**
 * 从条目摘信源配图。2026-12-13 线上实测：
 * pool items[].media[] 有图（32/40），日报 sections items[].thumbnail 有图（12/16）；
 * v1/items、story timeline 无图，hot cover 为 null。1x1 gif 为占位图须过滤。
 */
function extractItemImages(it: any, baseUrl: string): { url: string; width: number | null; height: number | null }[] {
  const candidates: any[] = [];
  if (Array.isArray(it.media)) candidates.push(...it.media);
  if (it.thumbnail) candidates.push(it.thumbnail);
  const out: { url: string; width: number | null; height: number | null }[] = [];
  const seen = new Set<string>();
  for (const m of candidates) {
    if (!m || (m.kind && m.kind !== "image")) continue;
    let url = String(typeof m === "string" ? m : m.url ?? "").trim();
    if (!url || url.startsWith("data:")) continue; // 占位 gif
    const width = typeof m.width === "number" ? m.width : null;
    const height = typeof m.height === "number" ? m.height : null;
    if (width !== null && height !== null && width <= 32 && height <= 32) continue;
    if (url.startsWith("/")) url = `${baseUrl}${url}`;
    if (!/^https?:\/\//.test(url) || seen.has(url)) continue;
    seen.add(url);
    out.push({ url, width, height });
  }
  return out;
}

function dateOf(v: any): string {
  return String(v ?? "").slice(0, 10);
}

function normalizeRaw(it: any, origin: string, baseUrl: string): RawItem | null {
  const title = String(it.title ?? "").trim();
  if (!title) return null;
  const id = String(it.id ?? it.itemId ?? "");
  return {
    key: id || title,
    title,
    summary: String(it.summary ?? ""),
    reason: String(it.reason ?? ""),
    sourceName: String(it.source?.name ?? it.sourceName ?? "未知信源"),
    date: dateOf(it.publishedAt ?? it.timelineAt ?? it.discoveredAt),
    score: typeof it.score === "number" ? it.score : null,
    url: String(it.links?.site ?? (id ? `${baseUrl}/items/${id}` : it.sourceUrl ?? "")),
    storyPublicId: it.storyPublicId ? String(it.storyPublicId) : null,
    origin,
    images: extractItemImages(it, baseUrl),
  };
}

const NUMBER_RE = /(\d[\d,]*\.?\d*)\s*(%|万辆|亿次|亿|万|座|台|辆|元|美元|公里|km|分钟|次|家|款|倍|天|年|纵|横)/g;

export function extractNumbers(text: string): { value: string; num: string; unit: string; context: string }[] {
  const out: { value: string; num: string; unit: string; context: string }[] = [];
  for (const m of String(text ?? "").matchAll(NUMBER_RE)) {
    const idx = m.index ?? 0;
    const context = text.slice(Math.max(0, idx - 14), idx + m[0].length + 10).replace(/\s+/g, "");
    out.push({ value: `${m[1]}${m[2]}`, num: m[1]!.replace(/,/g, ""), unit: m[2]!, context });
  }
  return out;
}

function extractQuotes(text: string): string[] {
  const out: string[] = [];
  for (const m of String(text ?? "").matchAll(/[“「]([^”」]{4,60})[”」]/g)) out.push(m[1]!);
  return out;
}

export async function buildEvidencePackV2(
  client: EvsirClient,
  opts: { topic: string; storyId?: string; days?: number; baseUrl: string; entityId?:string; category?:string; entityType?:string },
): Promise<EvidencePackV2> {
  const topic = opts.topic.trim();
  const days = opts.days ?? 30;
  const baseUrl = opts.baseUrl.replace(/\/+$/, "");
  const keywords = [...new Set([topic, ...topic.split(/[\s,，、+/|]+/)].map((s) => s.trim()).filter(Boolean))];
  const kwLower = keywords.map((k) => k.toLowerCase());
  const matchesTopic = (text: string) => {
    const t = text.toLowerCase();
    return kwLower.some((kw) => t.includes(kw));
  };

  // ---- 1. 多路取数 ----
  const [home, hotEntries, graph, v1Selected, v1All] = await Promise.all([
    client.fetchHomeInsights(),
    client.fetchHotEntries(),
    client.fetchGraphNetwork(opts.category, opts.entityType),
    client.fetchItems7d(topic, "selected", 30),
    client.fetchItems7d(topic, "all", 30),
  ]);

  // pool 分页补齐（每页 40 条，最多 3 页）
  const poolItems: any[] = [];
  let poolPages = 0;
  if (topic) {
    const first = await client.fetchPoolPage(topic, 1);
    poolItems.push(...first.items);
    poolPages = 1;
    const extra = Math.min(first.pageCount, 3);
    for (let p = 2; p <= extra; p++) {
      const page = await client.fetchPoolPage(topic, p);
      poolItems.push(...page.items);
      poolPages++;
    }
  }

  // 日报逐日回溯近 N 天（分批并发，避免瞬时打满）
  const dailyRaw: RawItem[] = [];
  let dailyDaysScanned = 0;
  if (topic) {
    const dates: string[] = [];
    const now = new Date();
    for (let i = 0; i < days; i++) {
      dates.push(shanghaiToday(new Date(now.getTime() - i * 86_400_000)));
    }
    for (let i = 0; i < dates.length; i += 6) {
      const batch = dates.slice(i, i + 6);
      const reports = await Promise.all(batch.map((d) => client.fetchDailyReport(d).catch(() => null)));
      reports.forEach((report, idx) => {
        if (!report) return;
        dailyDaysScanned++;
        for (const sec of report.sections ?? []) {
          for (const it of sec.items ?? []) {
            if (matchesTopic(`${it.title ?? ""} ${it.summary ?? ""}`)) {
              const raw = normalizeRaw({ ...it, publishedAt: it.publishedAt ?? batch[idx] }, "daily", baseUrl);
              if (raw) dailyRaw.push(raw);
            }
          }
        }
      });
    }
  }

  // 匹配热点事件 → story 脉络（developments + timeline）
  const hotMatches = hotEntries.filter((s: any) => {
    const pid = s.story?.publicId ?? s.publicId;
    if (opts.storyId && pid === opts.storyId) return true;
    return matchesTopic(`${s.story?.title ?? s.title ?? ""} ${s.summary ?? ""} ${s.latest ?? ""}`);
  });
  const storyIds = new Set<string>();
  if (opts.storyId) storyIds.add(opts.storyId);
  for (const m of hotMatches.slice(0, 3)) {
    const pid = m.story?.publicId ?? m.publicId;
    if (pid) storyIds.add(String(pid));
  }
  const storyDetails = (
    await Promise.all([...storyIds].map((pid) => client.fetchStoryDetail(pid).catch(() => null)))
  ).filter(Boolean);

  // ---- 2. 汇总原始条目并按 id 去重 ----
  const rawMap = new Map<string, RawItem>();
  const pushRaw = (raw: RawItem | null) => {
    if (!raw) return;
    const prev = rawMap.get(raw.key);
    if (!prev) { rawMap.set(raw.key, raw); return; }
    // v1 常无配图，保留同一报道在检索池与日报里的图片。
    const best = (raw.score ?? 0) > (prev.score ?? 0) ? raw : prev;
    rawMap.set(raw.key, {
      ...best,
      storyPublicId: best.storyPublicId || raw.storyPublicId || prev.storyPublicId,
      origin: [prev.origin, raw.origin].includes("story") ? "story" : best.origin,
      images: [...new Map([...prev.images, ...raw.images].map(img => [img.url, img])).values()],
    });
  };
  for (const it of [...v1Selected, ...v1All]) pushRaw(normalizeRaw(it, "v1", baseUrl));
  for (const it of poolItems) pushRaw(normalizeRaw(it, "pool", baseUrl));
  for (const raw of dailyRaw) pushRaw(raw);
  for (const sd of storyDetails) {
    for (const t of sd.timeline ?? []) {
      pushRaw(normalizeRaw({ ...t, storyPublicId: sd.publicId }, "story", baseUrl));
    }
  }
  const rawItems = [...rawMap.values()].filter((r) => !topic || matchesTopic(`${r.title} ${r.summary}`) || r.origin === "story");

  // ---- 3. 同事件合并：storyPublicId 相同或标题相似 > 0.45 ----
  const sorted = rawItems.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.date.localeCompare(a.date));
  interface Group { rep: RawItem; members: RawItem[] }
  const groups: Group[] = [];
  for (const item of sorted) {
    const g = groups.find(
      (x) =>
        (item.storyPublicId && x.rep.storyPublicId === item.storyPublicId) ||
        x.members.some((m) => item.storyPublicId && m.storyPublicId === item.storyPublicId) ||
        titleSimilarity(x.rep.title, item.title) > 0.55 ||
        // 同头条数字 + 标题有一定重叠 = 同事件（如「建成10000座」多信源报道）
        (titleSimilarity(x.rep.title, item.title) > 0.3 &&
          extractNumbers(x.rep.title).some((a) =>
            extractNumbers(item.title).some((b) => a.num === b.num && a.unit === b.unit),
          )),
    );
    if (g) g.members.push(item);
    else groups.push({ rep: item, members: [item] });
  }

  const evidence: EvidenceItem[] = groups.slice(0, 24).map((g, idx) => {
    const sources: EvidenceSource[] = [];
    const seenSrc = new Set<string>();
    for (const m of [...g.members].sort((a, b) => a.date.localeCompare(b.date))) {
      const k = `${m.sourceName}|${m.date}|${m.title}`;
      if (seenSrc.has(k)) continue;
      seenSrc.add(k);
      sources.push({ name: m.sourceName, date: m.date, score: m.score, url: m.url });
    }
    const dates = g.members.map((m) => m.date).filter(Boolean).sort();
    const images: EvidenceImage[] = [];
    const seenImg = new Set<string>();
    for (const m of g.members) {
      for (const img of m.images) {
        if (seenImg.has(img.url)) continue;
        seenImg.add(img.url);
        images.push({
          url: img.url,
          evidenceId: `E${idx + 1}`,
          sourceName: m.sourceName,
          sourceUrl: m.url,
          title: m.title,
          width: img.width,
          height: img.height,
        });
      }
    }
    // 摘要优先用代表条目自身的，避免误合并时串入其他事件的摘要
    const longestSummary = g.rep.summary ? g.rep : [...g.members].sort((a, b) => b.summary.length - a.summary.length)[0];
    return {
      id: `E${idx + 1}`,
      title: g.rep.title,
      summary: longestSummary?.summary ?? g.rep.summary,
      reason: g.rep.reason || longestSummary?.reason || "",
      date: dates[0] ?? "",
      score: g.rep.score,
      storyPublicId: g.rep.storyPublicId ?? g.members.find((m) => m.storyPublicId)?.storyPublicId ?? null,
      sources,
      images: images.slice(0, 4),
      origins: [...new Set(g.members.map((m) => m.origin))],
    };
  });
  const evidenceByTitle = new Map(evidence.map((e) => [e.title, e.id]));

  // ---- 4. 30 天时间线：证据事件 + story developments，按日期排序 ----
  const timelineMap = new Map<string, TimelineEntry>();
  for (const e of evidence) {
    if (!e.date) continue;
    timelineMap.set(`${e.date}|${e.title}`, {
      date: e.date,
      title: e.title,
      source: [...new Set(e.sources.map((s) => s.name))].join("、"),
      evidenceId: e.id,
    });
  }
  for (const sd of storyDetails) {
    for (const dev of sd.developments ?? []) {
      const date = dateOf(dev.occurredAt ?? dev.firstReportAt);
      if (!date || !dev.title) continue;
      const key = `${date}|${dev.title}`;
      if ([...timelineMap.values()].some((t) => titleSimilarity(t.title, dev.title) > 0.5)) continue;
      timelineMap.set(key, { date, title: String(dev.title), source: `脉络·${sd.title ?? ""}`, evidenceId: null });
    }
  }
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const timeline = [...timelineMap.values()].filter((t) => t.date >= cutoff).sort((a, b) => a.date.localeCompare(b.date));

  // ---- 5. 关键数据与引语抽取 ----
  const keyNumbers: KeyNumber[] = [];
  const seenNum = new Set<string>();
  const keyQuotes: KeyQuote[] = [];
  for (const e of evidence) {
    for (const n of extractNumbers(`${e.title}。${e.summary}`)) {
      const k = `${n.value}|${e.id}`;
      if (seenNum.has(k)) continue;
      seenNum.add(k);
      keyNumbers.push({ value: n.value, context: n.context, evidenceId: e.id });
    }
    for (const q of extractQuotes(e.summary)) keyQuotes.push({ quote: q, evidenceId: e.id });
  }

  // ---- 6. 反差候选：同事件多信源数字口径不一致 ----
  const contrasts: ContrastCandidate[] = [];
  groups.slice(0, 24).forEach((g, idx) => {
    if (g.members.length < 2) return;
    const byUnit = new Map<string, Map<string, string[]>>(); // unit -> num -> sources
    for (const m of g.members) {
      // 只比标题头条数字：摘要内同单位多为不同指标（总站 vs 换电站），不是口径冲突
      for (const n of extractNumbers(m.title)) {
        if (!byUnit.has(n.unit)) byUnit.set(n.unit, new Map());
        const vals = byUnit.get(n.unit)!;
        if (!vals.has(n.num)) vals.set(n.num, []);
        vals.get(n.num)!.push(m.sourceName);
      }
    }
    const diffs: string[] = [];
    for (const [unit, vals] of byUnit) {
      if (vals.size < 2) continue;
      const nums = [...vals.keys()].map(Number).filter((n) => n > 0);
      // 量级差 3 倍以上多为不同指标，不算反差
      if (nums.length >= 2 && Math.max(...nums) / Math.min(...nums) >= 3) continue;
      // 必须来自不同信源才算口径差异
      const srcSet = new Set([...vals.values()].flat());
      if (srcSet.size < 2) continue;
      const parts = [...vals.entries()].map(([num, srcs]) => `${num}${unit}（${[...new Set(srcs)].join("、")}）`);
      diffs.push(`「${unit}」口径不一：${parts.join(" vs ")}`);
    }
    if (diffs.length) contrasts.push({ evidenceId: `E${idx + 1}`, title: g.rep.title, diffs });
  });

  // 展示与主站一致的同篇关系。ID 优先，未选实体时只匹配全名或别名。
  const network = graphSlice(graph,topic,opts.entityId);
  const trends = (home?.trends ?? [])
    .filter((t: any) => matchesTopic(String(t.name ?? "")) || String(t.name ?? "").includes(topic))
    .map((t: any) => ({
      name: String(t.name),
      recentCount: Number(t.recentCount ?? 0),
      direction: String(t.direction ?? ""),
      dailyCounts: (t.dailyCounts ?? []).map((d: any) => ({ date: String(d.date), count: Number(d.count ?? 0) })),
    }));

  return {
    version: 2,
    fetchedAt: new Date().toISOString(),
    baseUrl,
    topic: topic || opts.storyId || "行业综合信号",
    keywords,
    days,
    trends,
    evidence,
    timeline,
    keyNumbers: keyNumbers.slice(0, 40),
    keyQuotes: keyQuotes.slice(0, 12),
    contrasts,
    images: [...new Map(evidence.flatMap((e) => e.images).map((img) => {
      // img-proxy 签名不同但原图相同视为同一张
      let key = img.url;
      try { key = new URL(img.url).searchParams.get("u") ?? img.url; } catch {}
      return [key, img] as const;
    })).values()].slice(0, 24),
    graph: network,
    stats: {
      rawItems: rawItems.length,
      mergedEvents: groups.length,
      dailyDaysScanned,
      dailyMatched: dailyRaw.length,
      poolPages,
    },
  };
}

export function formatPackV2Markdown(pack: EvidencePackV2, opts: { forPrompt?: boolean } = {}): string {
  const lines: string[] = [
    `# EVSir 结构化证据包 v2：${pack.topic}`,
    ``,
    `- **提取时间**：${pack.fetchedAt}`,
    `- **数据源**：${pack.baseUrl}（近 ${pack.days} 天：日报回溯 ${pack.stats.dailyDaysScanned} 天命中 ${pack.stats.dailyMatched} 条，pool ${pack.stats.poolPages} 页，原始 ${pack.stats.rawItems} 条合并为 ${pack.stats.mergedEvents} 个事件）`,
    `- **引用规则**：编号仅供内部核对；成稿正文禁止出现编号，改行文自然交代来源（「据《XX》报道」「EVSir 近30天追踪显示」）。`,
    ``,
  ];

  if (pack.trends.length) {
    lines.push(`## 一、趋势动量`, ``);
    for (const t of pack.trends) {
      const counts = t.dailyCounts.map((d) => d.count);
      const prev7 = counts.slice(0, 7).reduce((a, b) => a + b, 0);
      const last7 = counts.slice(7).reduce((a, b) => a + b, 0);
      lines.push(`- **${t.name}**：近7日 ${last7} 条 vs 前7日 ${prev7} 条，方向 ${t.direction}（逐日：${counts.join("/")}）`);
    }
    lines.push(``);
  }

  lines.push(`## 二、证据清单（同事件已合并，一事件一编号）`, ``);
  for (const e of pack.evidence) {
    const srcLine = e.sources.map((s) => `${s.name} ${s.date}${s.score !== null ? ` 评分${s.score}` : ""}`).join("；");
    lines.push(`### [${e.id}] ${e.title}`);
    lines.push(`- 信源：${srcLine}`);
    if (e.summary) lines.push(`- 摘要：${e.summary}`);
    if (e.reason) lines.push(`- 为何重要：${e.reason}`);
    const url = e.sources.find((s) => s.url)?.url;
    if (url) lines.push(`- 回链：${url}`);
    lines.push(``);
  }

  if (pack.timeline.length) {
    lines.push(`## 三、近 ${pack.days} 天时间线`, ``);
    for (const t of pack.timeline) {
      lines.push(`- ${t.date} ${t.evidenceId ? `[${t.evidenceId}] ` : ""}${t.title}（${t.source}）`);
    }
    lines.push(``);
  }

  if (pack.keyNumbers.length) {
    lines.push(`## 四、关键数据表（成稿数字只能从此表取）`, ``);
    lines.push(`| 数据 | 语境 | 证据 |`, `|---|---|---|`);
    for (const n of pack.keyNumbers) lines.push(`| ${n.value} | ${n.context} | [${n.evidenceId}] |`);
    lines.push(``);
  }

  if (pack.keyQuotes.length) {
    lines.push(`## 五、关键引语`, ``);
    for (const q of pack.keyQuotes) lines.push(`- “${q.quote}” [${q.evidenceId}]`);
    lines.push(``);
  }

  if (pack.contrasts.length) {
    lines.push(`## 六、反差候选（同事件信源口径差异，供提炼冲突）`, ``);
    for (const c of pack.contrasts) {
      lines.push(`- [${c.evidenceId}] ${c.title}`);
      for (const d of c.diffs) lines.push(`  - ${d}`);
    }
    lines.push(``);
  }

  if (pack.graph.edges.length) {
    lines.push(`## 七、EVSir 新闻图谱（按精选报道去重计篇，连线仅表示同篇提及）`, ``);
    if (pack.graph.focus) lines.push(`- 范围：${pack.graph.focus.scope}，图谱快照 ${pack.graph.focus.fetchedAt}，与选题回溯天数分开统计。实体链接 ${pack.graph.focus.url}`);
    lines.push(`- 核心节点：${pack.graph.nodes.map((n) => `${n.name}(${n.type}·提及${n.mentionCount})`).join("、")}`);
    for (const e of pack.graph.edges) {
      lines.push(`- ${e.source} — ${e.target}（证据 ${e.evidenceCount}，最新 ${e.latestAt}）`);
    }
    lines.push(``);
  }

  if (pack.images?.length) {
    lines.push(`## 八、信源配图清单（主理人勾选后插入正文，未勾选不进稿）`, ``);
    if (opts.forPrompt) {
      lines.push(`- 共 ${pack.images.length} 张可选配图，成稿时不要把图片链接写进正文，配图由主理人在精修区勾选插入。`, ``);
    } else {
      for (const img of pack.images) {
        lines.push(`- [${img.evidenceId}] 图源：${img.sourceName}｜${img.title}`);
        lines.push(`  - 图片：${img.url}`);
        if (img.sourceUrl) lines.push(`  - 回链：${img.sourceUrl}`);
      }
      lines.push(``);
    }
  }

  return lines.join("\n");
}
