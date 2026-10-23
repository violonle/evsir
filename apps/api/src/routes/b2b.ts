// B2B API (/api/b2b/*) — 企业版数据接口
// 情报类复用 site 的 publication/intelligence 层；企业内容走 enterprise 模块。
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { CategoryKey } from "@evsir/contracts/taxonomy";
import { enterprisePrincipal, createEnterpriseUser, createEnterpriseSession, endEnterpriseSession, enterpriseCookie, verifyEnterprisePassword } from "@evsir/backend/enterprise/auth";
import { hashReaderPassword } from "@evsir/backend/accounts/auth";
import { sql } from "@evsir/backend/db";
import { effectivePlan, planAtLeast } from "@evsir/backend/enterprise/tiers";
import { loadTimeline } from "@evsir/backend/publication/timeline";
import { loadHot, resolveStory, loadStoryDetail } from "@evsir/backend/publication/stories";
import { loadWatchlistActivity } from "@evsir/backend/publication/watchlists";
import { loadNegativeHotNews } from "@evsir/backend/publication/negativeNews";
import { listTrends, loadTrend } from "@evsir/backend/intelligence/trends";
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

function requireEnterpriseCsrf(req: FastifyRequest, reply: FastifyReply, csrf: string): boolean {
  const origin = req.headers.origin;
  const fetchSite = req.headers["sec-fetch-site"];
  let sameOrigin = fetchSite !== "cross-site";
  if (sameOrigin && origin) {
    try {
      sameOrigin = new URL(origin).origin === new URL(`${req.protocol}://${req.headers.host}`).origin;
    } catch {
      sameOrigin = false;
    }
  }
  if (!sameOrigin) {
    sendProblem(req, reply, { status: 403, code: "cross_origin", detail: "This request must come from this site." });
    return false;
  }
  if (req.headers["x-csrf-token"] !== csrf) {
    sendProblem(req, reply, { status: 403, code: "csrf_failed", detail: "Refresh the page and try again." });
    return false;
  }
  return true;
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
        csrf: user.csrf,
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

  // ---- 热点榜与事件详情：复用 C 端公开事件读取层 ----
  app.get("/api/b2b/hot", b2bHandler(async () => loadHot()));

  app.get("/api/b2b/negative-news", b2bHandler(async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=30");
    return loadNegativeHotNews(5);
  }));

  app.get("/api/b2b/stories/:publicId", b2bHandler(async (req, reply) => {
    const { publicId } = req.params as { publicId: string };
    let resolved = await resolveStory(publicId);
    if (resolved.kind === "merged") resolved = await resolveStory(resolved.target);
    if (resolved.kind !== "found") {
      return sendProblem(req, reply, { status: 404, code: "not_found", detail: "story not found" });
    }
    const story = await loadStoryDetail(resolved.storyId);
    if (!story) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "story not public" });
    return story;
  }));

  // ---- 企业用户舆情中心 ----
  app.get("/api/b2b/watchlists", b2bHandler(async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const user = await enterprisePrincipal(req.headers.cookie);
    if (!user) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录企业账户" });
    const rows = await sql<{ id: number; kind: "entity" | "topic" | "keyword"; term: string; created_at: Date }[]>`
      SELECT id, kind, term, created_at FROM enterprise_watchlist_items
      WHERE user_id = ${user.id} ORDER BY created_at DESC`;
    const watchlists = await Promise.all(rows.map(async (item) => ({
      id: item.id,
      kind: item.kind,
      term: item.term,
      createdAt: item.created_at.toISOString(),
      ...await loadWatchlistActivity(item.term),
    })));
    return { watchlists, plan: user.plan, limit: user.plan === "free" ? 20 : null };
  }));

  app.post("/api/b2b/watchlists", b2bHandler(async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const user = await enterprisePrincipal(req.headers.cookie);
    if (!user) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录企业账户" });
    if (!requireEnterpriseCsrf(req, reply, user.csrf)) return;
    const body = req.body && typeof req.body === "object" ? req.body as { kind?: unknown; term?: unknown } : {};
    const kind = body.kind;
    const term = typeof body.term === "string" ? body.term.trim().replace(/\s+/g, " ") : "";
    if (kind !== "entity" && kind !== "topic" && kind !== "keyword") {
      return sendProblem(req, reply, { status: 400, code: "invalid_watchlist_kind", detail: "请选择公司 / 主体、话题或关键词" });
    }
    if (term.length < 2 || term.length > 80) {
      return sendProblem(req, reply, { status: 400, code: "invalid_watchlist_term", detail: "监控词需为 2–80 个字符" });
    }
    const limit = user.plan === "free" ? 20 : null;
    const result = await sql.begin(async (tx) => {
      const [existing] = await tx<{ id: number }[]>`
        SELECT id FROM enterprise_watchlist_items WHERE user_id = ${user.id} AND kind = ${kind} AND term = ${term}`;
      if (existing) return { kind: "duplicate" as const };
      if (limit !== null) {
        await tx`SELECT id FROM enterprise_users WHERE id = ${user.id} FOR UPDATE`;
        const [count] = await tx<{ count: number }[]>`
          SELECT count(*)::int AS count FROM enterprise_watchlist_items WHERE user_id = ${user.id}`;
        if (Number(count?.count ?? 0) >= limit) return { kind: "limit" as const };
      }
      const [created] = await tx<{ id: number }[]>`
        INSERT INTO enterprise_watchlist_items (user_id, kind, term) VALUES (${user.id}, ${kind}, ${term})
        ON CONFLICT (user_id, kind, term) DO NOTHING RETURNING id`;
      return created ? { kind: "created" as const, id: created.id } : { kind: "duplicate" as const };
    });
    if (result.kind === "duplicate") return sendProblem(req, reply, { status: 409, code: "watchlist_duplicate", detail: "这项舆情已经在清单中" });
    if (result.kind === "limit") return sendProblem(req, reply, { status: 409, code: "watchlist_limit", detail: `免费账户最多保存 ${limit} 项` });
    return reply.code(201).send({ id: result.id });
  }));

  app.delete("/api/b2b/watchlists/:id", b2bHandler(async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const user = await enterprisePrincipal(req.headers.cookie);
    if (!user) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录企业账户" });
    if (!requireEnterpriseCsrf(req, reply, user.csrf)) return;
    const { id } = req.params as { id: string };
    if (!/^\d+$/.test(id)) return sendProblem(req, reply, { status: 400, code: "invalid_id", detail: "无效的舆情编号" });
    await sql`DELETE FROM enterprise_watchlist_items WHERE id = ${Number(id)} AND user_id = ${user.id}`;
    return { success: true };
  }));

  // ---- 趋势 ----
  app.get("/api/b2b/trends", b2bHandler(async () => listTrends()));

  app.get("/api/b2b/trends/:slug", b2bHandler(async (req, reply) => {
    const slug = (req.params as { slug: string }).slug;
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) {
      return sendProblem(req, reply, { status: 404, code: "not_found", detail: "trend not found" });
    }
    const trend = await loadTrend(slug);
    if (!trend) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "trend not found" });
    return trend;
  }));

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

  // ---- 定期报告：当前一期或指定期次 + 归档索引 ----
  app.get("/api/b2b/reports/:kind", b2bHandler(async (req, reply) => {
    const kind = (req.params as { kind: string }).kind as ReportKind;
    if (!["daily", "weekly", "monthly"].includes(kind)) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "unknown kind" });
    }
    const query = req.query as Record<string, string>;
    const index = await listReports(kind, 30);
    const key = query.key ?? index[0]?.key;
    const report = key ? await loadReport(kind, key) : null;
    if (query.key && !report) {
      return sendProblem(req, reply, { status: 404, code: "not_found", detail: "report not found" });
    }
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
    if (!user) {
      return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录" });
    }
    // 企业用户仅管理员（owner/admin）可创建定制方案；个人用户可自行创建
    const [membership] = await sql<{ role: string }[]>`SELECT role FROM organization_members WHERE user_id = ${user.id} LIMIT 1`;
    if (membership && membership.role !== "owner" && membership.role !== "admin") {
      return sendProblem(req, reply, { status: 403, code: "forbidden", detail: "仅企业管理员可创建定制方案" });
    }
    const body = req.body as {
      title?: string; keywords?: string[]; sources?: string[];
      updateCycle?: "realtime" | "daily" | "weekly"; wishlist?: string | null;
    };
    if (!body.title?.trim() || !body.keywords?.length) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "标题和关键字必填" });
    }
    const plan = await createCustomPlan({
      readerId: user.id,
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
