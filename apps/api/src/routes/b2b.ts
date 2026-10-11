// B2B API (/api/b2b/*) — 企业版数据接口
// 情报类复用 site 的 publication/intelligence 层；企业内容走 enterprise 模块。
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { CategoryKey } from "@evsir/contracts/taxonomy";
import { enterprisePrincipal, createEnterpriseUser, createEnterpriseSession, endEnterpriseSession, enterpriseCookie, verifyEnterprisePassword } from "@evsir/backend/enterprise/auth";
import { hashReaderPassword } from "@evsir/backend/accounts/auth";
import { sql } from "@evsir/backend/db";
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

async function enterprisePlanOf(req: FastifyRequest) {
  const user = await enterprisePrincipal(req.headers.cookie);
  if (!user) return { user: null, plan: "free" as const };
  return { user, plan: user.plan };
}

export function registerB2b(app: FastifyInstance) {
  // ---- B端独立账号：注册 / 登录 / 登出 / 当前用户 ----
  app.post("/api/b2b/auth/register", b2bHandler(async (req, reply) => {
    const body = req.body as { email?: string; password?: string; displayName?: string };
    const email = body.email?.trim().toLowerCase();
    const password = body.password ?? "";
    if (!email || !email.includes("@") || password.length < 6) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "邮箱格式不正确或密码少于6位" });
    }
    const [exists] = await sql<{ id: number }[]>`SELECT id FROM enterprise_users WHERE email = ${email}`;
    if (exists) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "该邮箱已注册" });
    }
    const userId = await createEnterpriseUser(email, password, body.displayName?.trim());
    const session = await createEnterpriseSession(userId, email, req.headers["user-agent"]);
    reply.header("Set-Cookie", enterpriseCookie(session.token, 60 * 60 * 24 * 30));
    return { user: { id: String(userId), email } };
  }));

  app.post("/api/b2b/auth/login", b2bHandler(async (req, reply) => {
    const body = req.body as { email?: string; password?: string };
    const email = body.email?.trim().toLowerCase();
    const password = body.password ?? "";
    if (!email || !password) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "请输入邮箱和密码" });
    }
    const [user] = await sql<{ id: number; email: string; password_hash: string }[]>`
      SELECT id, email, password_hash FROM enterprise_users WHERE email = ${email}`;
    if (!user || !(await verifyEnterprisePassword(password, user.password_hash))) {
      return sendProblem(req, reply, { status: 401, code: "invalid_credentials", detail: "邮箱或密码错误" });
    }
    const session = await createEnterpriseSession(user.id, user.email, req.headers["user-agent"]);
    reply.header("Set-Cookie", enterpriseCookie(session.token, 60 * 60 * 24 * 30));
    return { user: { id: String(user.id), email: user.email } };
  }));

  app.post("/api/b2b/auth/logout", b2bHandler(async (req, reply) => {
    await endEnterpriseSession(req.headers.cookie);
    reply.header("Set-Cookie", enterpriseCookie("", 0));
    return { success: true };
  }));

  app.get("/api/b2b/auth/me", b2bHandler(async (req) => {
    const user = await enterprisePrincipal(req.headers.cookie);
    if (!user) return { user: null };
    // 组织信息与角色（用于菜单权限与称呼）
    const [org] = await sql<{ org_id: number; org_name: string; role: string }[]>`
      SELECT m.org_id, o.name AS org_name, m.role
      FROM organization_members m JOIN organizations o ON o.id = m.org_id
      WHERE m.user_id = ${user.id} LIMIT 1`;
    return {
      user: {
        id: String(user.id),
        email: user.email,
        displayName: user.displayName,
        plan: user.plan,
        org: org ? { id: org.org_id, name: org.org_name, role: org.role } : null,
      },
    };
  }));

  // ---- 资料管理：修改昵称 / 密码 ----
  app.put("/api/b2b/auth/profile", b2bHandler(async (req, reply) => {
    const user = await enterprisePrincipal(req.headers.cookie);
    if (!user) {
      return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录" });
    }
    const body = req.body as { displayName?: string; newPassword?: string; currentPassword?: string };
    if (body.displayName !== undefined) {
      await sql`UPDATE enterprise_users SET display_name = ${body.displayName.trim() || null}, updated_at = now() WHERE id = ${user.id}`;
    }
    if (body.newPassword) {
      if (!body.currentPassword) {
        return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "修改密码需提供当前密码" });
      }
      const [row] = await sql<{ password_hash: string }[]>`SELECT password_hash FROM enterprise_users WHERE id = ${user.id}`;
      if (!row || !(await verifyEnterprisePassword(body.currentPassword, row.password_hash))) {
        return sendProblem(req, reply, { status: 401, code: "invalid_credentials", detail: "当前密码不正确" });
      }
      if (body.newPassword.length < 6) {
        return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "新密码至少 6 位" });
      }
      await sql`UPDATE enterprise_users SET password_hash = ${await hashReaderPassword(body.newPassword)}, updated_at = now() WHERE id = ${user.id}`;
    }
    return { success: true };
  }));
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
    const { plan } = await enterprisePlanOf(req);
    if (!planAtLeast(plan, "premium")) {
      return sendProblem(req, reply, { status: 402, code: "membership_required", detail: "图谱需要高级及以上会员" });
    }
    const q = req.query as Record<string, string>;
    return loadGraphNetwork({ category: null, type: q.type ?? null, limit: 1200 });
  }));

  // ---- 脉络（premium+）----
  app.get("/api/b2b/threads", b2bHandler(async (req, reply) => {
    const { plan } = await enterprisePlanOf(req);
    if (!planAtLeast(plan, "premium")) {
      return sendProblem(req, reply, { status: 402, code: "membership_required", detail: "新闻脉络需要高级及以上会员" });
    }
    return { threads: await listThreads() };
  }));

  // ---- 脉络详情：时间线节点（含源新闻链接）----
  app.get("/api/b2b/threads/:slug", b2bHandler(async (req, reply) => {
    const { plan } = await enterprisePlanOf(req);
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
    const { plan } = await enterprisePlanOf(req);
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
    const { plan } = await enterprisePlanOf(req);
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
    const { plan } = await enterprisePlanOf(req);
    const q = req.query as Record<string, string>;
    return listPublishedArticles({ plan, expertId: q.expertId ? Number(q.expertId) : undefined, limit: 20 });
  }));

  // ---- 周报 ----
  app.get("/api/b2b/weekly", b2bHandler(async (req) => {
    const { plan } = await enterprisePlanOf(req);
    return listPublishedWeekly({ plan, limit: 20 });
  }));

  // ---- 定制方案 ----
  app.post("/api/b2b/custom-plans", b2bHandler(async (req, reply) => {
    const { user } = await enterprisePlanOf(req);
    const body = req.body as {
      title?: string; keywords?: string[]; sources?: string[];
      updateCycle?: "realtime" | "daily" | "weekly"; wishlist?: string | null;
    };
    if (!body.title?.trim() || !body.keywords?.length) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "标题和关键字必填" });
    }
    const plan = await createCustomPlan({
      readerId: user?.id ?? null,
      title: body.title.trim(),
      keywords: body.keywords.map((k) => k.trim()).filter(Boolean).slice(0, 20),
      sources: (body.sources ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 20),
      updateCycle: body.updateCycle ?? "daily",
      wishlist: body.wishlist?.trim() || null,
    });
    return plan;
  }));

  app.get("/api/b2b/custom-plans", b2bHandler(async (req) => {
    const { user } = await enterprisePlanOf(req);
    return listCustomPlans(user?.id ?? null);
  }));

  /** 定制方案综合页：信息流 + 趋势 + 信号 + 脉络 + AI 分析位 */
  app.get("/api/b2b/custom-plans/:id/dashboard", b2bHandler(async (req, reply) => {
    const { plan } = await enterprisePlanOf(req);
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
