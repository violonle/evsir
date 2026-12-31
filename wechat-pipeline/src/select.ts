// 选品引擎：三指标交叉判定（趋势动量 × 多信源聚合事件 × 图谱新关键边）
// 平台出证据：所有分数都来自 evsir.vip 公开 API，输出附判定依据，不拍脑袋。

export interface TrendSignal {
  name: string;
  slug: string;
  prev7: number;
  last7: number;
  growth: number; // last7 / max(prev7,1)
  direction: string;
  score: number; // 0~100 归一化
}

export interface HotSignal {
  publicId: string;
  title: string;
  heat: number;
  trendPct: number;
  sourceCount: number;
  reportCount: number;
  sourceNames: string[];
  score: number; // 0~100
}

export interface GraphSignal {
  entityId: string;
  name: string;
  type: string;
  mentionCount: number;
  recentEdges: { other: string; otherType: string; evidenceCount: number; latestAt: string }[];
  score: number; // 0~100
}

export interface TopicCandidate {
  topic: string;
  totalScore: number;
  hits: { trend: boolean; hot: boolean; graph: boolean };
  evidence: string[];
  suggestedColumn: "signal" | "graph" | "digest";
  generateHint: string;
}

const JUNK_ENTITY = /^(正式上市|上市|发布|新车|车型|汽车|电动汽车|新能源|202\d|20\d\d年?)$/;

function isJunkName(name: string): boolean {
  const n = name.trim();
  if (n.length < 2) return true;
  if (/^\d+$/.test(n)) return true; // 纯数字词如「2027」
  if (JUNK_ENTITY.test(n)) return true;
  return false;
}

function normalize(values: number[]): number[] {
  const max = Math.max(...values, 1);
  return values.map((v) => Math.round((v / max) * 100));
}

export function scoreTrends(trends: any[]): TrendSignal[] {
  const raw = (trends ?? [])
    .filter((t) => t?.name && !isJunkName(String(t.name)))
    .map((t) => {
      const counts: number[] = (t.dailyCounts ?? []).map((d: any) => Number(d.count ?? 0));
      const prev7 = counts.slice(0, 7).reduce((a, b) => a + b, 0);
      const last7 = counts.slice(7).reduce((a, b) => a + b, 0);
      const growth = last7 / Math.max(prev7, 1);
      // 动量 = 量级 × 涨幅（涨幅封顶 3 倍，防止低基数虚高）
      const momentum = last7 * Math.min(growth, 3);
      return {
        name: String(t.name),
        slug: String(t.slug ?? ""),
        prev7,
        last7,
        growth: Math.round(growth * 100) / 100,
        direction: String(t.direction ?? ""),
        momentum,
      };
    })
    .filter((t) => t.last7 >= 3);
  const scores = normalize(raw.map((t) => t.momentum));
  return raw
    .map((t, i) => ({ ...t, score: scores[i]! }))
    .sort((a, b) => b.score - a.score);
}

export function scoreHotStories(entries: any[]): HotSignal[] {
  const raw = (entries ?? []).map((s) => {
    const heat = Number(s.heat ?? 0);
    const sourceCount = Number(s.sourceCount ?? s.sourceNames?.length ?? 0);
    const reportCount = Number(s.reportCount ?? 0);
    const trendPct = Number(s.trendPct ?? 0);
    // 多信源聚合权重最高：单信源再热也只是单点信号
    const agg = heat * (1 + 0.6 * Math.max(sourceCount - 1, 0)) + reportCount * 1.5 + Math.max(trendPct, 0) * 0.1;
    return {
      publicId: String(s.story?.publicId ?? s.publicId ?? ""),
      title: String(s.story?.title ?? s.title ?? ""),
      heat,
      trendPct,
      sourceCount,
      reportCount,
      sourceNames: Array.isArray(s.sourceNames) ? s.sourceNames : [],
      agg,
    };
  });
  const scores = normalize(raw.map((s) => s.agg));
  return raw
    .map((s, i) => ({ ...s, score: scores[i]! }))
    .sort((a, b) => b.score - a.score);
}

export function scoreGraphEntities(
  entities: any[],
  relations: any[],
  opts: { recentDays?: number; now?: Date } = {},
): GraphSignal[] {
  const now = opts.now ?? new Date();
  const cutoff = new Date(now.getTime() - (opts.recentDays ?? 3) * 86_400_000).toISOString();
  const byId = new Map<string, any>((entities ?? []).map((e) => [String(e.id), e]));

  // 图谱边全是 co_mentioned、confidence 恒定，无区分度；
  // 「新关键边」只认三个信号：近 3 天连上 + 证据数高 + 两端实体有意义。
  const perEntity = new Map<string, GraphSignal["recentEdges"]>();
  for (const r of relations ?? []) {
    const latestAt = String(r.latestAt ?? "");
    if (latestAt < cutoff) continue;
    const evidenceCount = Number(r.evidenceCount ?? 0);
    if (evidenceCount < 3) continue;
    const src = byId.get(String(r.source));
    const tgt = byId.get(String(r.target));
    if (!src || !tgt || src.id === tgt.id) continue;
    if (isJunkName(String(src.name)) || isJunkName(String(tgt.name))) continue;
    for (const [self, other] of [
      [src, tgt],
      [tgt, src],
    ] as const) {
      const list = perEntity.get(String(self.id)) ?? [];
      list.push({
        other: String(other.name),
        otherType: String(other.type ?? ""),
        evidenceCount,
        latestAt: latestAt.slice(0, 10),
      });
      perEntity.set(String(self.id), list);
    }
  }

  const raw = [...perEntity.entries()].map(([id, edges]) => {
    const e = byId.get(id)!;
    const edgeScore = edges.reduce((a, x) => a + x.evidenceCount, 0);
    // 公司/技术实体比单车型更值得做选题；提及量做底噪校正
    const typeWeight = e.type === "company" ? 1.5 : e.type === "technology" ? 1.3 : e.type === "person" ? 1.1 : 0.8;
    return {
      entityId: id,
      name: String(e.name),
      type: String(e.type ?? ""),
      mentionCount: Number(e.mentionCount ?? 0),
      recentEdges: edges.sort((a, b) => b.evidenceCount - a.evidenceCount).slice(0, 5),
      rawScore: edgeScore * typeWeight + Math.log10(Number(e.mentionCount ?? 0) + 1) * 2,
    };
  });
  const scores = normalize(raw.map((r) => r.rawScore));
  return raw
    .map((r, i) => ({ ...r, score: scores[i]! }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 20);
}

function nameMatches(candidate: string, text: string): boolean {
  const c = candidate.toLowerCase();
  const t = text.toLowerCase();
  return t.includes(c) || c.includes(t);
}

export function buildCandidates(input: {
  trends: TrendSignal[];
  hot: HotSignal[];
  graph: GraphSignal[];
  hotTopics: { name: string; recent?: number }[];
}): TopicCandidate[] {
  const { trends, hot, graph, hotTopics } = input;

  // 候选池：趋势词 + 活跃话题 + 图谱强实体 + 热点事件中出现的实体名
  const pool = new Map<string, { trend?: TrendSignal; graph?: GraphSignal; topicRecent?: number }>();
  for (const t of trends) pool.set(t.name, { ...pool.get(t.name), trend: t });
  // 图谱信号按名回填所有候选（趋势词可能不在图谱 Top 12，但有新边就是交叉命中）
  const graphByName = new Map(graph.map((g) => [g.name, g]));
  for (const g of graph.slice(0, 12)) {
    if (!pool.has(g.name)) pool.set(g.name, {});
    pool.get(g.name)!.graph = g;
  }
  for (const [name, sig] of pool) {
    if (!sig.graph && graphByName.has(name)) sig.graph = graphByName.get(name);
  }
  for (const ht of hotTopics ?? []) {
    if (isJunkName(ht.name)) continue;
    if (!pool.has(ht.name)) pool.set(ht.name, {});
    pool.get(ht.name)!.topicRecent = ht.recent;
  }

  const candidates: TopicCandidate[] = [];
  for (const [topic, sig] of pool) {
    const hotHits = hot.filter((h) => nameMatches(topic, h.title));
    const trendHit = Boolean(sig.trend);
    const graphHit = Boolean(sig.graph);
    const hotHit = hotHits.length > 0;
    const hitCount = [trendHit, hotHit, graphHit].filter(Boolean).length;
    if (hitCount === 0) continue;

    const trendScore = sig.trend?.score ?? 0;
    const graphScore = sig.graph?.score ?? 0;
    const hotScore = hotHits.length ? Math.max(...hotHits.map((h) => h.score)) : 0;
    const topicBonus = sig.topicRecent ? Math.min(sig.topicRecent, 30) * 0.5 : 0;

    // 三指标同向是天然高潜：命中数做乘数，单指标再强也压不过交叉命中
    const crossMultiplier = hitCount === 3 ? 1.6 : hitCount === 2 ? 1.25 : 1.0;
    const totalScore = Math.round(
      (trendScore * 0.4 + hotScore * 0.35 + graphScore * 0.25 + topicBonus) * crossMultiplier,
    );

    const evidence: string[] = [];
    if (sig.trend) {
      evidence.push(
        `趋势动量：近7日 ${sig.trend.last7} 条 vs 前7日 ${sig.trend.prev7} 条（${sig.trend.growth}×，${sig.trend.direction}）`,
      );
    }
    for (const h of hotHits.slice(0, 2)) {
      evidence.push(
        `聚合事件：「${h.title}」${h.sourceCount} 信源/${h.reportCount} 篇报道，热度 ${h.heat}（${h.trendPct >= 0 ? "+" : ""}${h.trendPct}%）`,
      );
    }
    if (sig.graph) {
      const edges = sig.graph.recentEdges
        .slice(0, 3)
        .map((e) => `${e.other}（证据 ${e.evidenceCount}，${e.latestAt}）`)
        .join("、");
      evidence.push(`图谱新边：近3天新连 ${edges}；实体累计提及 ${sig.graph.mentionCount}`);
    }
    if (sig.topicRecent) evidence.push(`活跃话题：近期 ${sig.topicRecent} 条`);

    const suggestedColumn: TopicCandidate["suggestedColumn"] =
      sig.graph && (sig.graph.type === "company" || sig.graph.type === "technology") && !trendHit
        ? "graph"
        : "signal";

    candidates.push({
      topic,
      totalScore,
      hits: { trend: trendHit, hot: hotHit, graph: graphHit },
      evidence,
      suggestedColumn,
      generateHint: `node wechat-pipeline/cli.ts generate --column ${suggestedColumn} --topic "${topic}" --thesis "<主理人主张>"`,
    });
  }

  return candidates.sort((a, b) => b.totalScore - a.totalScore).slice(0, 8);
}

export function formatSelectMarkdown(input: {
  fetchedAt: string;
  baseUrl: string;
  trends: TrendSignal[];
  hot: HotSignal[];
  graph: GraphSignal[];
  candidates: TopicCandidate[];
}): string {
  const lines: string[] = [
    `# EVSir 选题推荐单（三指标交叉判定）`,
    ``,
    `- **采集时间**：${input.fetchedAt}`,
    `- **数据源**：${input.baseUrl}`,
    `- **判定规则**：趋势动量（14天涨幅）× 多信源聚合事件 × 图谱新关键边，三指标同向优先`,
    ``,
    `## 推荐选题（按交叉分排序）`,
    ``,
  ];
  input.candidates.forEach((c, i) => {
    const hitLabel = [c.hits.trend && "趋势", c.hits.hot && "聚合", c.hits.graph && "图谱"]
      .filter(Boolean)
      .join("+");
    lines.push(`### ${i + 1}. ${c.topic}（交叉分 ${c.totalScore}｜命中 ${hitLabel}｜建议栏目 ${c.suggestedColumn}）`);
    for (const e of c.evidence) lines.push(`- ${e}`);
    lines.push(`- 出稿：\`${c.generateHint}\``, ``);
  });

  lines.push(`## 指标明细`, ``, `### 趋势动量（近7日 vs 前7日）`, ``);
  for (const t of input.trends.slice(0, 8)) {
    lines.push(`- **${t.name}**：${t.prev7} → ${t.last7} 条（${t.growth}×，${t.direction}，动量分 ${t.score}）`);
  }
  lines.push(``, `### 多信源聚合事件`, ``);
  for (const h of input.hot.slice(0, 8)) {
    lines.push(
      `- **${h.title}**：${h.sourceCount} 信源/${h.reportCount} 篇，热度 ${h.heat}（${h.trendPct >= 0 ? "+" : ""}${h.trendPct}%），聚合分 ${h.score} \`--story ${h.publicId}\``,
    );
  }
  lines.push(``, `### 图谱新关键边（近3天）`, ``);
  for (const g of input.graph.slice(0, 8)) {
    const edges = g.recentEdges.map((e) => `${e.other}×${e.evidenceCount}`).join("、");
    lines.push(`- **${g.name}**（${g.type}，提及 ${g.mentionCount}）：新连 ${edges}，图谱分 ${g.score}`);
  }
  lines.push(``);
  return lines.join("\n");
}
