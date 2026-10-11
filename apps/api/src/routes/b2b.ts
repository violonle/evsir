// B2B API (/api/b2b/*) — 企业版数据接口
// 情报类复用 site 的 publication/intelligence 层；企业内容走 enterprise 模块。
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { CategoryKey } from "@evsir/contracts/taxonomy";
import { readerPrincipal } from "@evsir/backend/accounts/auth";
import { effectivePlan, planAtLeast } from "@evsir/backend/enterprise/tiers";
import { loadTimeline } from "@evsir/backend/publication/timeline";
import { loadHotStrip } from "@evsir/backend/events/hot-read";
import { listTrends } from "@evsir/backend/intelligence/trends";
import { listGraphEntities, loadEntityGraph, loadGraphNetwork } from "@evsir/backend/intelligence/graph";
import { listThreads, loadThread } from "@evsir/backend/intelligence/threads";
import { listReports, loadReport, type ReportKind } from "@evsir/backend/publication/reports";
import { getReportWithMetrics } from "@evsir/backend/enterprise/financials";
import { listFinancialArticles, getFinancialAnalysis } from "@evsir/backend/enterprise/financialSources";
import { listExperts, listPublishedArticles } from "@evsir/backend/enterprise/experts";
import { listPublishedWeekly } from "@evsir/backend/enterprise/weekly";
import { createCustomPlan, listCustomPlans, getCustomPlan } from "@evsir/backend/enterprise/customPlans";
import { loadPool } from "@evsir/backend/publication/pool";
import { sendProblem } from "../http/respond.ts";

/** B端分类 → C端 taxonomy 映射 */
const B2B_CATEGORY_MAP: Record<string, CategoryKey[]> = {
  vehicle: ["vehicle_news"],
  supply: ["industry_economy"],
  policy: ["industry_economy"],
  tech: ["smart_driving_cabin", "powertrain_chassis", "ai"],
  market: ["industry_economy"],
};

type Handler = (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

function b2bHandler(fn: Handler): Handler {
  return async (req, reply) => {
    try {
      return await fn(req, reply);
    } catch (error) {
      req.log.error({ err: error, path: req.url.split("?")[0] }, "b2b api error");
      return sendProblem(req, reply, { status: 503, code: "temporarily_unavailable", detail: "temporarily unavailable" });
    }
  };
}

async function readerPlanOf(req: FastifyRequest) {
  const reader = await readerPrincipal(req.headers.cookie);
  if (!reader) return { reader: null, plan: "free" as const };
  return { reader, plan: await effectivePlan(reader.id) };
}

export function registerB2b(app: FastifyInstance) {
  // ---- 情报中心：B端分类映射到 site timeline ----
  app.get("/api/b2b/intel", b2bHandler(async (req, reply) => {
    const q = req.query as Record<string, string>;
    const b2bCat = q.category ?? null;
    const channel = q.channel === "x" || q.channel === "news" || q.channel === "firstParty" ? q.channel : "all";
    const siteCats = b2bCat ? B2B_CATEGORY_MAP[b2bCat] ?? null : null;
    if (b2bCat && !siteCats) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "unknown category" });
    }
    if (!siteCats) {
      return loadTimeline({ channel, category: null, tag: null, topic: null, topicTags: null });
    }
    // 多分类合并：各取一页按时间归并
    const pages = await Promise.all(
      siteCats.map((c) => loadTimeline({ channel, category: c, tag: null, topic: null, topicTags: null, limit: 20 }))
    );
    const cards = pages
      .flatMap((p) => p.cards)
      .sort((a, b) => +new Date(b.item.timelineAt) - +new Date(a.item.timelineAt))
      .slice(0, 20);
    return { ...pages[0], cards, filters: { ...pages[0].filters, category: null } };
  }));

  // ---- 热点 ----
  app.get("/api/b2b/hot", b2bHandler(async () => loadHotStrip()));

  // ---- 趋势 ----
  app.get("/api/b2b/trends", b2bHandler(async () => listTrends()));

  // ---- 图谱（premium+）----
  app.get("/api/b2b/graph/network", b2bHandler(async (req, reply) => {
    const { plan } = await readerPlanOf(req);
    if (!planAtLeast(plan, "premium")) {
      return sendProblem(req, reply, { status: 402, code: "membership_required", detail: "图谱需要高级及以上会员" });
    }
    const q = req.query as Record<string, string>;
    return loadGraphNetwork({ category: null, type: q.type ?? null, limit: 1200 });
  }));

  // ---- 脉络（premium+）----
  app.get("/api/b2b/threads", b2bHandler(async (req, reply) => {
    const { plan } = await readerPlanOf(req);
    if (!planAtLeast(plan, "premium")) {
      return sendProblem(req, reply, { status: 402, code: "membership_required", detail: "新闻脉络需要高级及以上会员" });
    }
    return { threads: await listThreads() };
  }));

  // ---- 脉络详情：时间线节点（含源新闻链接）----
  app.get("/api/b2b/threads/:slug", b2bHandler(async (req, reply) => {
    const { plan } = await readerPlanOf(req);
    if (!planAtLeast(plan, "premium")) {
      return sendProblem(req, reply, { status: 402, code: "membership_required", detail: "新闻脉络需要高级及以上会员" });
    }
    const { slug } = req.params as { slug: string };
    const detail = await loadThread(slug);
    if (!detail) {
      return sendProblem(req, reply, { status: 404, code: "not_found", detail: "脉络不存在" });
    }
    return detail;
  }));

  // ---- 图谱实体详情（premium+，对齐 C 端 /graph/:id）----
  app.get("/api/b2b/graph/entities/:id", b2bHandler(async (req, reply) => {
    const { plan } = await readerPlanOf(req);
    if (!planAtLeast(plan, "premium")) {
      return sendProblem(req, reply, { status: 402, code: "membership_required", detail: "图谱实体详情需要高级及以上会员" });
    }
    const { id } = req.params as { id: string };
    const data = await loadEntityGraph(id);
    if (!data) {
      return sendProblem(req, reply, { status: 404, code: "not_found", detail: "实体不存在" });
    }
    return data;
  }));

  // ---- 报告：最新一期 + 导航 ----
  app.get("/api/b2b/reports/:kind/latest", b2bHandler(async (req, reply) => {
    const kind = (req.params as { kind: string }).kind as ReportKind;
    if (!["daily", "weekly", "monthly"].includes(kind)) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "unknown kind" });
    }
    const index = await listReports(kind, 30);
    const latest = index[0];
    const report = latest ? await loadReport(kind, latest.key) : null;
    return { kind, report, index };
  }));

  // ---- 财报中心 ----
  app.get("/api/b2b/financials/:entityId", b2bHandler(async (req, reply) => {
    const { plan } = await readerPlanOf(req);
    if (!planAtLeast(plan, "premium")) {
      return sendProblem(req, reply, { status: 402, code: "membership_required", detail: "财报中心需要高级及以上会员" });
    }
    const { entityId } = req.params as { entityId: string };
    const q = req.query as Record<string, string>;
    const period = q.period ?? null;
    const withMetrics = period ? await getReportWithMetrics(entityId, period) : null;
    const [brandWeekly, institutions, analysis] = await Promise.all([
      listFinancialArticles(entityId, "brand_weekly", 10),
      listFinancialArticles(entityId, "institution", 10),
      period ? getFinancialAnalysis(entityId, period) : null,
    ]);
    return { entityId, report: withMetrics, brandWeekly, institutions, analysis };
  }));

  // ---- 专家专栏 ----
  app.get("/api/b2b/experts", b2bHandler(async () => listExperts(true)));
  app.get("/api/b2b/expert-articles", b2bHandler(async (req) => {
    const { plan } = await readerPlanOf(req);
    const q = req.query as Record<string, string>;
    return listPublishedArticles({ plan, expertId: q.expertId ? Number(q.expertId) : undefined, limit: 20 });
  }));

  // ---- 周报 ----
  app.get("/api/b2b/weekly", b2bHandler(async (req) => {
    const { plan } = await readerPlanOf(req);
    return listPublishedWeekly({ plan, limit: 20 });
  }));

  // ---- 定制方案 ----
  app.post("/api/b2b/custom-plans", b2bHandler(async (req, reply) => {
    const { reader } = await readerPlanOf(req);
    const body = req.body as {
      title?: string; keywords?: string[]; sources?: string[];
      updateCycle?: "realtime" | "daily" | "weekly"; wishlist?: string | null;
    };
    if (!body.title?.trim() || !body.keywords?.length) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "标题和关键字必填" });
    }
    const plan = await createCustomPlan({
      readerId: reader?.id ?? null,
      title: body.title.trim(),
      keywords: body.keywords.map((k) => k.trim()).filter(Boolean).slice(0, 20),
      sources: (body.sources ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 20),
      updateCycle: body.updateCycle ?? "daily",
      wishlist: body.wishlist?.trim() || null,
    });
    return plan;
  }));

  app.get("/api/b2b/custom-plans", b2bHandler(async (req) => {
    const { reader } = await readerPlanOf(req);
    return listCustomPlans(reader?.id ?? null);
  }));

  /** 定制方案综合页：信息流 + 趋势 + 信号 + 脉络 + AI 分析位 */
  app.get("/api/b2b/custom-plans/:id/dashboard", b2bHandler(async (req, reply) => {
    const { plan } = await readerPlanOf(req);
    if (!planAtLeast(plan, "premium")) {
      return sendProblem(req, reply, { status: 402, code: "membership_required", detail: "定制方案需要高级及以上会员" });
    }
    const { id } = req.params as { id: string };
    const customPlan = await getCustomPlan(Number(id));
    if (!customPlan) {
      return sendProblem(req, reply, { status: 404, code: "not_found", detail: "定制方案不存在" });
    }
    const q = customPlan.keywords.join(" ");
    const matchKw = (name: string) => customPlan.keywords.some((kw) => name.includes(kw));
    const [pool, trends, threads] = await Promise.all([
      loadPool({ channel: "all", category: null, tag: null, topic: null, q, tab: "relevance", page: 1 }).catch(() => null),
      listTrends().catch(() => []),
      listThreads().catch(() => []),
    ]);
    return {
      plan: customPlan,
      feed: pool?.items ?? [],
      trends: trends.filter((t) => matchKw(t.name)).slice(0, 8),
      signals: trends.filter((t) => matchKw(t.name) && (t.direction === "up" || t.direction === "new")).slice(0, 8),
      threads: threads.filter((t) => matchKw(t.name)).slice(0, 6),
    };
  }));
}
