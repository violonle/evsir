import { productionGraph } from "./production-graph.ts";
// EVSir 2.0 公开与可选会员接口客户端（零外部依赖，使用 Node 24+ 原生 fetch）

export interface EvsirClientConfig {
  baseUrl: string;
  cookie?: string;
  timeoutMs?: number;
}

export interface ApiFetchResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

export interface RadarBundle {
  fetchedAt: string;
  baseUrl: string;
  homeInsights: any | null;
  trendingSignals: any[];
  hotStories: any[];
  latestDaily: any | null;
  latestWeekly: any | null;
  premiumUnlocked: boolean;
}

export interface TopicPack {
  fetchedAt: string;
  baseUrl: string;
  topic: string;
  storyId?: string;
  items: any[];
  poolItems: any[];
  hotMatches: any[];
  storyDetails: any[];
  graphNodes: any[];
  graphEdges: any[];
  matchingTrends: any[];
  latestDaily: any | null;
  latestWeekly: any | null;
}

export class EvsirClient {
  private readonly baseUrl: string;
  private readonly cookie: string;
  private readonly timeoutMs: number;

  constructor(cfg: EvsirClientConfig) {
    this.baseUrl = cfg.baseUrl.replace(/\/+$/, "");
    this.cookie = cfg.cookie?.trim() ?? "";
    this.timeoutMs = cfg.timeoutMs ?? 20_000;
  }

  private async getJson<T>(path: string): Promise<ApiFetchResult<T>> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      Accept: "application/json",
      "User-Agent": "EVSir-WeChat-Pipeline/1.0",
    };
    if (this.cookie) headers.Cookie = this.cookie;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, { headers, signal: controller.signal });
      if (!res.ok) {
        return { ok: false, status: res.status, data: null, error: `HTTP ${res.status}` };
      }
      const data = (await res.json()) as T;
      return { ok: true, status: res.status, data };
    } catch (err) {
      return { ok: false, status: 0, data: null, error: err instanceof Error ? err.message : String(err) };
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchRadar(): Promise<RadarBundle> {
    const [homeRes, trendingRes, hotRes, dailyRes, weeklyRes] = await Promise.all([
      this.getJson<any>("/api/site/home-insights"),
      this.getJson<{ signals?: any[] }>("/api/site/trending"),
      this.getJson<any>("/api/site/hot"),
      dailyClient.getJson<any>("/api/site/reports/daily/latest-page"),
      this.cookie ? this.getJson<any>("/api/site/reports/weekly/latest-page") : Promise.resolve({ ok: false, status: 402, data: null }),
    ]);

    const hotStories = Array.isArray(hotRes.data?.entries)
      ? hotRes.data.entries
      : Array.isArray(hotRes.data?.items)
        ? hotRes.data.items
        : Array.isArray(hotRes.data?.stories)
          ? hotRes.data.stories
          : Array.isArray(hotRes.data)
            ? hotRes.data
            : [];

    return {
      fetchedAt: new Date().toISOString(),
      baseUrl: this.baseUrl,
      homeInsights: homeRes.data,
      trendingSignals: trendingRes.data?.signals ?? [],
      hotStories,
      latestDaily: dailyRes.data?.report ?? dailyRes.data ?? null,
      latestWeekly: weeklyRes.ok ? (weeklyRes.data?.report ?? weeklyRes.data ?? null) : null,
      premiumUnlocked: Boolean(this.cookie && weeklyRes.ok),
    };
  }

  async fetchTopicPack(opts: { topic?: string; storyId?: string; limit?: number }): Promise<TopicPack> {
    const topic = opts.topic?.trim() ?? "";
    const limit = opts.limit ?? 20;
    const encodedTopic = encodeURIComponent(topic);

    const [v1Selected, v1All, poolRes, hotRes, homeRes, graphRes, dailyRes, weeklyRes] = await Promise.all([
      topic
        ? this.getJson<{ items?: any[] }>(`/api/v1/items?mode=selected&window=7d&q=${encodedTopic}&limit=${limit}`)
        : this.getJson<{ items?: any[] }>(`/api/v1/items?mode=selected&window=7d&limit=${limit}`),
      topic
        ? this.getJson<{ items?: any[] }>(`/api/v1/items?mode=all&window=7d&q=${encodedTopic}&limit=${limit}`)
        : Promise.resolve({ ok: true, status: 200, data: { items: [] } }),
      topic
        ? this.getJson<any>(`/api/site/pool?q=${encodedTopic}&tab=relevance&page=1`)
        : Promise.resolve({ ok: true, status: 200, data: null }),
      this.getJson<any>("/api/site/hot"),
      this.getJson<any>("/api/site/home-insights"),
      this.fetchGraphNetwork().then(data=>({data})),
      dailyClient.getJson<any>("/api/site/reports/daily/latest-page"),
      this.cookie ? this.getJson<any>("/api/site/reports/weekly/latest-page") : Promise.resolve({ ok: false, status: 402, data: null }),
    ]);

    // 合并精选和公开条目并去重
    const seenIds = new Set<string>();
    const items: any[] = [];
    for (const src of [v1Selected.data?.items ?? [], v1All.data?.items ?? []]) {
      for (const it of src) {
        const key = it.id ?? it.title;
        if (!seenIds.has(key)) {
          seenIds.add(key);
          items.push(it);
        }
      }
    }

    const poolItems: any[] = Array.isArray(poolRes.data?.items) ? poolRes.data.items.slice(0, limit) : [];

    // 匹配热点事件并拉取详情
    const allHot: any[] = Array.isArray(hotRes.data?.entries)
      ? hotRes.data.entries
      : Array.isArray(hotRes.data?.items)
        ? hotRes.data.items
        : Array.isArray(hotRes.data?.stories)
          ? hotRes.data.stories
          : [];
    const keywords = topic
      ? topic
          .split(/[\s,，、+/|]+/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      : [];

    const hotMatches = allHot.filter((s) => {
      const pid = s.story?.publicId ?? s.publicId ?? s.id;
      const title = s.story?.title ?? s.title ?? "";
      if (opts.storyId && pid === opts.storyId) return true;
      if (!keywords.length) return true;
      const hay = `${title} ${s.summary ?? s.digest ?? ""} ${s.latest ?? ""} ${(s.sourceNames ?? []).join(" ")}`.toLowerCase();
      return keywords.some((kw) => hay.includes(kw));
    });

    const targetStoryIds = new Set<string>();
    if (opts.storyId) targetStoryIds.add(opts.storyId);
    for (const m of hotMatches.slice(0, 3)) {
      const pid = m.story?.publicId ?? m.publicId ?? m.links?.story?.split("/").pop();
      if (pid) targetStoryIds.add(pid);
    }

    const storyDetails = (
      await Promise.all(
        [...targetStoryIds].map(async (pid) => {
          const res = await this.getJson<any>(`/api/site/stories/${encodeURIComponent(pid)}`);
          return res.ok ? res.data : null;
        }),
      )
    ).filter(Boolean);

    // 从实体图谱筛选与主题相关的子图
    const rawNodes: any[] = graphRes.data.entities;
    const rawEdges: any[] = graphRes.data.relations;
    let graphNodes: any[] = [];
    let graphEdges: any[] = [];

    if (keywords.length > 0 && rawNodes.length > 0) {
      const seedIds = new Set<string>();
      for (const n of rawNodes) {
        const hay = `${n.name ?? ""} ${n.label ?? ""} ${n.slug ?? ""} ${n.type ?? ""}`.toLowerCase();
        if (keywords.some((kw) => hay.includes(kw))) {
          seedIds.add(String(n.id ?? n.slug ?? n.name));
        }
      }
      const neighborIds = new Set<string>(seedIds);
      graphEdges = rawEdges.filter((e) => {
        const s = String(e.source ?? e.from ?? e.sourceId ?? "");
        const t = String(e.target ?? e.to ?? e.targetId ?? "");
        const rel = `${e.label ?? ""} ${e.relation ?? ""} ${e.evidence ?? ""}`.toLowerCase();
        const hit = seedIds.has(s) || seedIds.has(t) || keywords.some((kw) => rel.includes(kw));
        if (hit) {
          neighborIds.add(s);
          neighborIds.add(t);
        }
        return hit;
      });
      graphNodes = rawNodes.filter((n) => neighborIds.has(String(n.id ?? n.slug ?? n.name))).slice(0, 30);
      graphEdges = graphEdges.slice(0, 40);
    } else {
      graphNodes = rawNodes.slice(0, 20);
      graphEdges = rawEdges.slice(0, 25);
    }

    const allTrends: any[] = homeRes.data?.trends ?? [];
    const matchingTrends = keywords.length
      ? allTrends.filter((t) => keywords.some((kw) => `${t.name ?? ""} ${t.slug ?? ""}`.toLowerCase().includes(kw)))
      : allTrends;

    return {
      fetchedAt: new Date().toISOString(),
      baseUrl: this.baseUrl,
      topic: topic || opts.storyId || "行业综合信号",
      storyId: opts.storyId,
      items,
      poolItems,
      hotMatches: hotMatches.slice(0, 6),
      storyDetails,
      graphNodes,
      graphEdges,
      matchingTrends,
      latestDaily: dailyRes.data?.report ?? dailyRes.data ?? null,
      latestWeekly: weeklyRes.ok ? (weeklyRes.data?.report ?? weeklyRes.data ?? null) : null,
    };
  }

  /** 选品引擎输入：趋势（含14日逐日计数）+ 热点聚合 + 实体图谱全量边 */
  async fetchSelectInputs() {
    const [homeRes, hotRes, graphRes] = await Promise.all([
      this.getJson<any>("/api/site/home-insights"),
      this.getJson<any>("/api/site/hot"),
      this.fetchGraphNetwork().then(data=>({data})),
    ]);
    return {
      fetchedAt: new Date().toISOString(),
      baseUrl: this.baseUrl,
      trends: homeRes.data?.trends ?? [],
      hotTopics: homeRes.data?.hotTopics ?? [],
      topics: homeRes.data?.topics ?? [],
      hotEntries: hotRes.data?.entries ?? [],
      entities: graphRes.data?.entities ?? [],
      relations: graphRes.data?.relations ?? [],
    };
  }

  /** 日报全量（指定日期或最新一期），供日报简报解构 */
  async fetchDailyReport(date?: string) {
    if (date) {
      const res = await dailyClient.getJson<any>(`/api/site/reports/daily/${encodeURIComponent(date)}`);
      if (!res.ok && res.status !== 404) throw Error("日报接口请求失败：" + res.error);
      return res.ok ? (res.data?.report ?? res.data) : null;
    }
    const res = await dailyClient.getJson<any>("/api/site/reports/daily/latest-page");
    return res.ok ? (res.data?.report ?? null) : null;
  }

  /** 证据包 v2 / 图卡取数：以下均为公开接口的薄封装，字段形状 2026-12-13 实测 */
  async fetchHomeInsights() {
    const res = await this.getJson<any>("/api/site/home-insights");
    return res.data;
  }

  async fetchHotEntries(): Promise<any[]> {
    const res = await this.getJson<any>("/api/site/hot");
    return res.data?.entries ?? [];
  }

  async fetchGraphNetwork(category="",type="") {
    return productionGraph(category,type).catch(()=>({entities:[],relations:[],url:"",scope:"",fetchedAt:""}));
  }

  async fetchStoryDetail(publicId: string) {
    const res = await this.getJson<any>(`/api/site/stories/${encodeURIComponent(publicId)}`);
    return res.ok ? res.data : null;
  }

  async fetchPoolPage(query: string, page = 1) {
    const res = await this.getJson<any>(`/api/site/pool?q=${encodeURIComponent(query)}&tab=relevance&page=${page}`);
    return {
      items: Array.isArray(res.data?.items) ? res.data.items : [],
      total: Number(res.data?.total ?? 0),
      pageCount: Number(res.data?.pageCount ?? 1),
    };
  }

  async fetchItems7d(query: string, mode: "selected" | "all" = "all", limit = 30): Promise<any[]> {
    const q = query ? `&q=${encodeURIComponent(query)}` : "";
    const res = await this.getJson<any>(`/api/v1/items?mode=${mode}&window=7d${q}&limit=${limit}`);
    return res.data?.items ?? [];
  }
}

export function formatRadarMarkdown(radar: RadarBundle): string {
  const lines: string[] = [
    `# EVSir 公众号选题雷达单`,
    ``,
    `- **采集时间**：${radar.fetchedAt}`,
    `- **数据源**：${radar.baseUrl}${radar.premiumUnlocked ? "（已解锁会员周报/脉络）" : "（公开情报模式）"}`,
    ``,
  ];

  if (radar.homeInsights?.headline) {
    const h = radar.homeInsights.headline;
    lines.push(`## 今日头条信号`, ``, `- **${h.title ?? "无标题"}**（评分：${h.score ?? "-"}｜来源：${h.sourceName ?? h.source ?? "-"}）`);
    if (h.whyItMatters ?? h.summary) lines.push(`  - 为何重要：${h.whyItMatters ?? h.summary}`);
    lines.push(``);
  }

  const trends: any[] = radar.homeInsights?.trends ?? [];
  if (trends.length > 0) {
    lines.push(`## 近 7~14 日趋势雷达（适合「信号拐点」栏目）`, ``);
    trends.forEach((t, i) => {
      lines.push(`${i + 1}. **${t.name}**（近7日 ${t.recentCount ?? "-"} 条｜方向：${t.direction ?? "-"}）`);
    });
    lines.push(``);
  }

  if (radar.trendingSignals.length > 0) {
    lines.push(`## 动量飙升信号（近14日算法排序）`, ``);
    radar.trendingSignals.slice(0, 10).forEach((s, i) => {
      const title = s.item?.title ?? s.title ?? s.name ?? "信号";
      const source = s.item?.sourceName ?? s.item?.source?.name ?? "";
      const score = s.momentumScore ?? s.momentum ?? s.score ?? "-";
      lines.push(`${i + 1}. **${title}**（动量 ${score}${source ? `｜${source}` : ""}）`);
    });
    lines.push(``);
  }

  if (radar.hotStories.length > 0) {
    lines.push(`## 当前热点聚类事件（适合「信号拐点 / 脉络拆解」）`, ``);
    radar.hotStories.slice(0, 10).forEach((s, i) => {
      const pid = s.story?.publicId ?? s.publicId ?? s.links?.story?.split("/").pop() ?? s.id ?? "";
      const title = s.story?.title ?? s.title ?? "热点事件";
      const sources = Array.isArray(s.sourceNames) ? s.sourceNames.join("、") : "";
      const meta = s.reportCount ? `（${s.reportCount}篇报道｜热度 ${s.heat ?? "-"}）` : "";
      lines.push(`${i + 1}. **${title}**${meta} ${pid ? `\`--story ${pid}\`` : ""}`);
      if (sources) lines.push(`   - 信源：${sources}`);
    });
    lines.push(``);
  }

  const hotTopics: any[] = radar.homeInsights?.hotTopics ?? radar.homeInsights?.topics ?? [];
  if (hotTopics.length > 0) {
    lines.push(`## 活跃实体/话题索引（适合「图谱拆局」栏目）`, ``);
    lines.push(hotTopics.map((t) => `**${t.name}**（${t.recent ?? t.total ?? "-"}条）`).join(" ｜ "));
    lines.push(``);
  }

  lines.push(
    `## 下一步执行命令示例`,
    ``,
    "```bash",
    `# 1. 针对某个话题打包证据并一键出稿（信号拐点）`,
    `node wechat-pipeline/cli.ts generate --column signal --topic "换电" --thesis "增程的未来是纯电，纯电的未来是换电"`,
    ``,
    `# 2. 针对某家车企/赛道做图谱拆局`,
    `node wechat-pipeline/cli.ts generate --column graph --topic "比亚迪"`,
    ``,
    `# 3. 生成本周 EVSir 周期信号榜`,
    `node wechat-pipeline/cli.ts generate --column digest`,
    "```",
  );
  return lines.join("\n");
}

export function formatPackMarkdown(pack: TopicPack): string {
  const lines: string[] = [
    `# EVSir 结构化证据包：${pack.topic}`,
    ``,
    `- **提取时间**：${pack.fetchedAt}`,
    `- **数据源**：${pack.baseUrl}`,
    `- **匹配资讯**：${pack.items.length} 条（公开搜索池 ${pack.poolItems.length} 条）`,
    `- **匹配热点事件**：${pack.storyDetails.length} 个｜**实体图谱节点/关系**：${pack.graphNodes.length} / ${pack.graphEdges.length}`,
    ``,
  ];

  if (pack.matchingTrends.length > 0) {
    lines.push(`## 一、趋势动量指标`, ``);
    for (const t of pack.matchingTrends) {
      lines.push(`- **${t.name}**：近期报道 ${t.recentCount ?? "-"} 条，趋势方向 ${t.direction ?? "-"}`);
    }
    lines.push(``);
  }

  if (pack.storyDetails.length > 0) {
    lines.push(`## 二、聚类事件脉络`, ``);
    for (const sd of pack.storyDetails) {
      const st = sd.story ?? sd;
      lines.push(`### ${st.title ?? "事件"}`);
      if (st.digest) lines.push(`- **综述**：${st.digest}`);
      if (st.latest) lines.push(`- **最新进展**：${st.latest}`);
      const reports: any[] = st.reports ?? [];
      for (const r of reports.slice(0, 10)) {
        lines.push(`  - [${r.publishedAt ?? ""}] ${r.source?.name ?? r.sourceName ?? ""}：${r.title}`);
      }
      lines.push(``);
    }
  }

  if (pack.graphNodes.length > 0 || pack.graphEdges.length > 0) {
    lines.push(`## 三、实体关系图谱证据`, ``);
    if (pack.graphNodes.length > 0) {
      lines.push(`- **核心节点**：${pack.graphNodes.map((n) => `${n.name ?? n.label}(${n.type ?? "实体"})`).join("、")}`);
    }
    if (pack.graphEdges.length > 0) {
      lines.push(`- **关键关系边**：`);
      const nodeMap = new Map(pack.graphNodes.map((n) => [String(n.id ?? n.slug), n.name ?? n.label ?? n.id]));
      for (const e of pack.graphEdges.slice(0, 25)) {
        const s = nodeMap.get(String(e.source ?? e.from)) ?? e.sourceName ?? e.source;
        const t = nodeMap.get(String(e.target ?? e.to)) ?? e.targetName ?? e.target;
        lines.push(`  - ${s} —[${e.relation ?? e.label ?? "关联"}]→ ${t}${e.evidence ? `（证据：${e.evidence}）` : ""}`);
      }
    }
    lines.push(``);
  }

  const combinedItems = pack.items.length > 0 ? pack.items : pack.poolItems;
  if (combinedItems.length > 0) {
    lines.push(`## 四、高分报道与一手事实清单`, ``);
    combinedItems.slice(0, 18).forEach((it, idx) => {
      const source = it.source?.name ?? it.sourceName ?? "未知信源";
      const date = (it.publishedAt ?? it.discoveredAt ?? "").slice(0, 10);
      const score = it.score !== null && it.score !== undefined ? `｜评分 ${it.score}` : "";
      lines.push(`${idx + 1}. **${it.title}**（${source}｜${date}${score}）`);
      if (it.summary) lines.push(`   - 摘要：${it.summary}`);
      if (it.reason) lines.push(`   - 为何重要：${it.reason}`);
      const link = it.links?.site ?? it.links?.original ?? it.url ?? "";
      if (link) lines.push(`   - 链接：${link}`);
    });
    lines.push(``);
  }

  const report = pack.latestWeekly ?? pack.latestDaily;
  if (report) {
    lines.push(`## 五、最新周期报告参考（${pack.latestWeekly ? "周报" : "日报"}）`, ``);
    if (report.lead?.title) lines.push(`- **导语**：${report.lead.title} — ${report.lead.leadParagraph ?? ""}`);
    const sections: any[] = report.sections ?? [];
    for (const sec of sections.slice(0, 4)) {
      lines.push(`- **【${sec.label ?? sec.title ?? "板块"}】**`);
      for (const it of (sec.items ?? []).slice(0, 5)) {
        lines.push(`  - ${it.title}：${it.summary ?? ""}`);
      }
    }
    lines.push(``);
  }

  return lines.join("\n");
}

// 公众号日报固定读取 EVSir 正式站的公开发布版本，不随其他数据源的地址或登录凭证切换。
export const DAILY_ORIGIN = "https://evsir.vip";
const dailyClient = new EvsirClient({baseUrl:DAILY_ORIGIN,timeoutMs:12000});
export async function productionDaily(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error("日报日期格式错误");
  const report = await dailyClient.fetchDailyReport(date);
  if (!report) throw Error(date + " 的 EVSir 日报尚未发布");
  if (report.kind !== "daily" || report.key !== date || !Array.isArray(report.sections)) {
    throw Error("EVSir 日报日期或数据格式不匹配");
  }
  return report;
}
