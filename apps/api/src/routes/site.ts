// First-party site API (/api/site/*). Not public, not versioned, never called /api/v2.
// Public article data comes from the shared publication layer; the lightweight opinion list reads
// an optional reader session only to mark that reader's own interactions.
import { FEATURES } from "@evsir/industry/features";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { isCategoryKey, isChannelKey, type CategoryKey, type ChannelKey } from "@evsir/contracts/taxonomy";
import type { HomeInsightsResponse } from "@evsir/contracts/site";
import { InvalidCursorError } from "@evsir/backend/lib/cursor";
import { exportMarkdown, loadItemDetail, siteItemDetail } from "@evsir/backend/publication/detail";
import { loadPool, SearchBusyError } from "@evsir/backend/publication/pool";
import { loadTimeline } from "@evsir/backend/publication/timeline";
import { loadStoryFollowups } from "@evsir/backend/publication/followups";
import { loadDevelopments, loadGroupReports } from "@evsir/backend/publication/groups";
import { loadTopicTags } from "@evsir/backend/publication/topics";
import { loadHotStrip } from "@evsir/backend/events/hot-read";
import { loadChangelog, siteMeta } from "@evsir/backend/site/meta";
import { loadContact, loadMakerAvatar } from "@evsir/backend/site/contact";
import { loadSiteStats } from "@evsir/backend/site/stats";
import { itemAvailability } from "@evsir/backend/publication/availability";
import { listIndustryOpinions, loadTrendVote } from "@evsir/backend/publication/opinions";
import { readerPrincipal } from "@evsir/backend/accounts/auth";
import { listTopicSummaries, loadTopicPage } from "@evsir/backend/publication/topics";
import { listGraphEntities, loadEntityGraph, loadGraphNetwork } from "@evsir/backend/intelligence/graph";
import { listThreads, loadThread } from "@evsir/backend/intelligence/threads";
import { listTrends, loadTrend, loadTrendTopic } from "@evsir/backend/intelligence/trends";
import { listMomentumSignals } from "@evsir/backend/publication/momentum";
import { loadHomepageHeadline } from "@evsir/backend/publication/headline";
import { listLatestAnalystTrendReports, listPublicTrendReports } from "@evsir/backend/intelligence/trend-reports";
import { registerFeedback } from "./feedback.ts";

import { loadHot, loadStoryDetail, resolveStory } from "@evsir/backend/publication/stories";
import { listReports, loadReport, reportNavigation, loadReportNavigation, loadReportMonth, type ReportKind } from "@evsir/backend/publication/reports";
import { loadSiteCodexResetPage, loadSiteCodexResetDay } from "@evsir/backend/publication/monitor";
import { codexResetVersion } from "@evsir/backend/monitor/read";
import { cached } from "@evsir/backend/lib/cache";
import { looseQuery, sendJsonWithEtag, sendProblem } from "../http/respond.ts";

type Handler = (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

const codexVersion = cached(() => codexResetVersion(), { freshMs: 5_000, maxStaleMs: 5_000 });

class BadRequest extends Error {}

/** Cache until the earliest pending release in scope (an absolute deadline shared with any proxy or CDN in front). */
export function cacheUntil(reply: FastifyReply, defaultSeconds: number, refreshAt: string | null, now = Date.now()) {
  let seconds = defaultSeconds;
  if (refreshAt) seconds = Math.max(0, Math.min(seconds, Math.floor((Date.parse(refreshAt) - now) / 1000)));
  reply.header("Cache-Control", seconds > 0 ? `public, max-age=${seconds}, s-maxage=${seconds}` : "no-cache");
  reply.header("X-Accel-Expires", `@${Math.floor(now / 1000) + seconds}`);
  return `public, max-age=${seconds}, s-maxage=${seconds}`;
}

export function siteHandler(fn: Handler): Handler {
  return async (req, reply) => {
    try {
      return await fn(req, reply);
    } catch (error) {
      if (error instanceof BadRequest) return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: error.message });
      if (error instanceof InvalidCursorError) return sendProblem(req, reply, { status: 400, code: "invalid_cursor", detail: error.message });
      if (error instanceof SearchBusyError) {
        return sendProblem(req, reply, { status: 503, code: "temporarily_unavailable", detail: "search busy", retryAfter: error.retryAfter });
      }
      req.log.error({ err: error, path: req.url.split("?")[0] }, "site api error");
      return sendProblem(req, reply, { status: 503, code: "temporarily_unavailable", detail: "temporarily unavailable", retryAfter: 10 });
    }
  };
}

async function requirePremium(req: FastifyRequest, reply: FastifyReply, feature: string) {
  reply.header("Cache-Control", "private, no-store");
  const reader = await readerPrincipal(req.headers.cookie);
  if (reader?.plan === "premium") return true;
  sendProblem(req, reply, { status: 402, code: "membership_required", detail: `${feature}需要高级会员。` });
  return false;
}

export interface FilterParams {
  channel: ChannelKey;
  category: CategoryKey | null;
  tag: string | null;
  topic: string | null;
  topicTags: string[] | null;
}

export async function parseFilters(q: Record<string, string>): Promise<FilterParams> {
  const channel = q.channel ?? "all";
  if (!isChannelKey(channel)) throw new BadRequest("invalid channel");
  const category = q.category ?? null;
  if (category !== null && !isCategoryKey(category)) throw new BadRequest("invalid category");
  const tag = q.tag?.trim() ? q.tag.trim().slice(0, 60) : null;
  const topic = q.topic?.trim() || null;
  let topicTags: string[] | null = null;
  if (topic) {
    topicTags = await loadTopicTags(topic);
    if (!topicTags) throw new BadRequest("unknown topic");
  }
  return { channel, category: category as CategoryKey | null, tag, topic, topicTags };
}

export function registerSite(app: FastifyInstance) {
  app.get("/api/site/meta", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, siteMeta(), { etagPrefix: "meta", cacheControl: "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/opinions", siteHandler(async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const signalId = looseQuery(req).signalId?.trim() ?? "";
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(signalId)) return sendProblem(req, reply, { status: 400, code: "invalid_item", detail: "无效的内容编号。" });
    const reader = await readerPrincipal(req.headers.cookie);
    const suppliedKey = String(req.headers["x-user-key"] ?? "").slice(0, 100);
    const userKey = reader ? String(reader.id) : /^anon-[a-z0-9_-]{6,80}$/i.test(suppliedKey) ? suppliedKey : "";
    const result = await listIndustryOpinions(signalId, userKey);
    if (!result) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "内容不存在或已下架。" });
    return result;
  }));

  app.get("/api/site/items/:id/trend-vote", siteHandler(async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const id = (req.params as { id: string }).id;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "内容不存在。" });
    const reader = await readerPrincipal(req.headers.cookie);
    const supplied = String(req.headers["x-user-key"] ?? "").slice(0, 100);
    const userKey = reader ? String(reader.id) : /^anon-[a-z0-9_-]{6,80}$/i.test(supplied) ? supplied : "";
    const state = await loadTrendVote(id, userKey);
    if (!state) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "内容不存在或已下架。" });
    return state;
  }));

  if (FEATURES.codexResetMonitor) registerCodexReset(app);

  app.get("/api/site/timeline", siteHandler(async (req, reply) => {
    const q = looseQuery(req);
    const filters = await parseFilters(q);
    const limit = Math.min(Math.max(Number(q.limit) || 20, 1), 40);
    const unfiltered = filters.channel === "all" && !filters.category && !filters.tag && !filters.topic && !q.cursor;
    const [data, hot] = await Promise.all([
      loadTimeline({ ...filters, cursor: q.cursor || null, limit }),
      unfiltered ? loadHotStrip() : null,
    ]);
    const body = { ...data, hot, generatedAt: new Date().toISOString() };
    const cc = cacheUntil(reply, 60, data.refreshAt);
    return sendJsonWithEtag(req, reply, body, { etagPrefix: "tl", cacheControl: cc, etagOf: { ...data, hot } });
  }));

  app.get("/api/site/pool", siteHandler(async (req, reply) => {
    const q = looseQuery(req);
    const filters = await parseFilters(q);
    const page = Math.min(Math.max(Number(q.page) || 1, 1), 50);
    const search = q.q?.trim() ? q.q.trim().slice(0, 200) : null;
    const tab = q.tab === "relevance" ? "relevance" : "time";
    const data = await loadPool({ ...filters, q: search, tab, page });
    const { generatedAt: _, ...content } = data;
    return sendJsonWithEtag(req, reply, data, { etagPrefix: "pool", cacheControl: "public, max-age=60, s-maxage=60", etagOf: content });
  }));

  app.get("/api/site/items/:id", siteHandler(async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "item not found" });
    const result = await loadItemDetail(id);
    if (result.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "item not found", cacheControl: "public, max-age=60" });
    return sendJsonWithEtag(req, reply, siteItemDetail(result.detail), { etagPrefix: "item", cacheControl: "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/site/items/:id/original", siteHandler(async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "item not found" });
    const result = await loadItemDetail(id);
    if (result.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "item not found", cacheControl: "public, max-age=60" });
    return sendJsonWithEtag(req, reply, siteItemDetail(result.detail, true), { etagPrefix: "item-original", cacheControl: "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/site/stories/:publicId/followups", siteHandler(async (req, reply) => {
    const result = await loadStoryFollowups((req.params as { publicId: string }).publicId);
    if (!result) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "story not found" });
    return reply.header("Cache-Control", "no-store").send(result);
  }));

  app.get("/api/site/groups/:factId/reports", siteHandler(async (req, reply) => {
    const q = looseQuery(req);
    const filters = await parseFilters(q);
    const take = Math.min(Math.max(Number(q.take) || 20, 1), 40);
    const data = await loadGroupReports({ factPublicId: (req.params as { factId: string }).factId, ...filters, cursor: q.cursor || null, take, revision: q.revision || null });
    if (data.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "reading group unavailable" });
    if (data.kind === "changed") return sendProblem(req, reply, { status: 409, code: "group_changed", detail: "reading group changed; reload it" });
    reply.header("Cache-Control", "no-store");
    return reply.send(data.body);
  }));

  app.get("/api/site/stories/:publicId/developments", siteHandler(async (req, reply) => {
    const q = looseQuery(req);
    const filters = await parseFilters(q);
    const take = Math.min(Math.max(Number(q.take) || 10, 1), 20);
    const data = await loadDevelopments({ storyPublicId: (req.params as { publicId: string }).publicId, ...filters, cursor: q.cursor || null, take, revision: q.revision || null });
    if (data.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "reading group unavailable" });
    if (data.kind === "changed") return sendProblem(req, reply, { status: 409, code: "group_changed", detail: "reading group changed; reload it" });
    reply.header("Cache-Control", "no-store");
    return reply.send(data.body);
  }));

  app.get("/api/site/contact", siteHandler(async (req, reply) => {
    const [contact, makerAvatar] = await Promise.all([loadContact(), loadMakerAvatar()]);
    return sendJsonWithEtag(req, reply, { ...contact, makerAvatar }, { etagPrefix: "contact", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  app.get("/api/site/stats", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, await loadSiteStats(), { etagPrefix: "stats", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  app.get("/api/site/changelog", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, loadChangelog(), { etagPrefix: "changelog", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  app.get("/api/site/items/availability", siteHandler(async (req, reply) => {
    const ids = (looseQuery(req).ids ?? "").split(",").filter(Boolean);
    reply.header("Cache-Control", "no-store");
    return reply.send(await itemAvailability(ids));
  }));

  app.get("/api/site/topics", siteHandler(async (req, reply) => {
    if (!(await requirePremium(req, reply, "主题索引"))) return;
    return reply.send({ topics: await listTopicSummaries() });
  }));

  app.get("/api/site/home-insights", siteHandler(async (_req, reply) => {
    const [headline, trends, topics] = await Promise.all([loadHomepageHeadline(), listTrends(), listTopicSummaries()]);
    const response: HomeInsightsResponse = {
      headline,
      trends: trends.slice(0, 5).map(({ slug, name, recentCount, direction, dailyCounts }) => ({ slug, name, recentCount, direction, dailyCounts })),
      topics: topics.slice(0, 7).map(({ slug, name, total, recent }) => ({ slug, name, total, recent })),
      hotTopics: [...topics]
        .filter((topic) => topic.total > 0)
        .sort((a, b) => b.recent - a.recent || b.total - a.total || a.name.localeCompare(b.name))
        .slice(0, 5)
        .map(({ slug, name, recent }) => ({ slug, name, recent })),
    };
    reply.header("Cache-Control", "public, max-age=15, stale-while-revalidate=15");
    return reply.send(response);
  }));

  app.get("/api/site/topics/:slug", siteHandler(async (req, reply) => {
    if (!(await requirePremium(req, reply, "主题索引"))) return;
    const slug = (req.params as { slug: string }).slug;
    const page = Number(looseQuery(req).page ?? 1);
    const data = Number.isInteger(page) ? await loadTopicPage(slug, page) : null;
    if (!data) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "topic page not found", cacheControl: "public, max-age=60" });
    return reply.send(data);
  }));

  app.get("/api/site/graph/entities", siteHandler(async (req, reply) => {
    if (!(await requirePremium(req, reply, "图谱"))) return;
    const q = looseQuery(req);
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 100);
    return reply.send({ entities: await listGraphEntities(q.q ?? "", limit) });
  }));

  app.get("/api/site/graph/network", siteHandler(async (req, reply) => {
    const q = looseQuery(req);
    const category = q.category ?? null;
    if (category && !isCategoryKey(category)) throw new BadRequest("invalid category");
    const type = q.type?.trim() || null;
    if (type && !["company", "product", "technology", "person", "event"].includes(type)) throw new BadRequest("invalid entity type");
    const limit = q.limit === "all" ? 2000 : Math.min(Math.max(Number(q.limit) || 1200, 1), 2000);
    const data = await loadGraphNetwork({ category: category as CategoryKey | null, type, limit });
    return reply.send(data);
  }));

  app.get("/api/site/graph/entities/:id", siteHandler(async (req, reply) => {
    if (!(await requirePremium(req, reply, "图谱"))) return;
    const id = (req.params as { id: string }).id;
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(id)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "graph entity not found" });
    const data = await loadEntityGraph(id);
    if (!data) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "graph entity not found", cacheControl: "public, max-age=60" });
    return reply.send(data);
  }));

  app.get("/api/site/threads", siteHandler(async (req, reply) => {
    if (!(await requirePremium(req, reply, "新闻脉络"))) return;
    return reply.send({ threads: await listThreads() });
  }));

  app.get("/api/site/threads/:slug", siteHandler(async (req, reply) => {
    if (!(await requirePremium(req, reply, "新闻脉络"))) return;
    const slug = (req.params as { slug: string }).slug;
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "news thread not found" });
    const data = await loadThread(slug);
    if (!data) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "news thread not found", cacheControl: "public, max-age=60" });
    return reply.send(data);
  }));

  app.get("/api/site/trends", siteHandler(async (req, reply) => {
    if (!(await requirePremium(req, reply, "信号与趋势"))) return;
    return reply.send({ trends: await listTrends() });
  }));

  app.get("/api/site/trending", siteHandler(async (req, reply) => {
    const data = { signals: await listMomentumSignals(), generatedAt: new Date().toISOString() };
    return reply.send(data);
  }));

  app.get("/api/site/trend-reports", siteHandler(async (req, reply) => {
    if (!(await requirePremium(req, reply, "趋势报告"))) return;
    const limit = Math.min(Math.max(Number(looseQuery(req).limit) || 12, 1), 24);
    return reply.send({ reports: await listLatestAnalystTrendReports(limit) });
  }));

  app.get("/api/site/trends/:slug", siteHandler(async (req, reply) => {
    if (!(await requirePremium(req, reply, "信号与趋势"))) return;
    const slug = (req.params as { slug: string }).slug;
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "trend not found" });
    const data = await loadTrend(slug);
    if (!data) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "trend not found", cacheControl: "public, max-age=60" });
    return reply.send(data);
  }));

  app.get("/api/site/trends/:slug/reports", siteHandler(async (req, reply) => {
    if (!(await requirePremium(req, reply, "趋势情报报告"))) return;
    reply.header("Cache-Control", "no-store");
    const slug = (req.params as { slug: string }).slug;
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug) || !(await loadTrendTopic(slug))) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "trend not found" });
    const reader = await readerPrincipal(req.headers.cookie);
    return listPublicTrendReports(slug, reader?.plan === "premium");
  }));

  registerFeedback(app);


  app.get("/api/site/hot", siteHandler(async (req, reply) => {
    const data = await loadHot();
    return sendJsonWithEtag(req, reply, data, { etagPrefix: "hot", cacheControl: "public, max-age=30, s-maxage=30" });
  }));

  app.get("/api/site/stories/:publicId", siteHandler(async (req, reply) => {
    const publicId = (req.params as { publicId: string }).publicId;
    const found = await resolveStory(publicId);
    if (found.kind === "merged") {
      return reply.code(308).header("Location", `/api/site/stories/${found.target}`).header("Cache-Control", "public, max-age=300").send({ mergedInto: found.target });
    }
    if (found.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "story not found", cacheControl: "public, max-age=60" });
    const data = await loadStoryDetail(found.storyId);
    if (!data) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "story not public", cacheControl: "public, max-age=60" });
    return sendJsonWithEtag(req, reply, data, { etagPrefix: "story", cacheControl: "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/site/reports/:kind", siteHandler(async (req, reply) => {
    const kind = (req.params as { kind: string }).kind;
    if (!["daily", "weekly", "monthly"].includes(kind)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "unknown report kind" });
    if (kind !== "daily" && !(await requirePremium(req, reply, "周报和月报"))) return;
    const data = await listReports(kind as ReportKind);
    return sendJsonWithEtag(req, reply, { kind, items: data }, { etagPrefix: "reports", cacheControl: kind !== "daily" ? "private, no-store" : "public, max-age=60, s-maxage=60" });
  }));

  // The latest report page needs its archive selector and the report in one HTTP request.
  app.get("/api/site/reports/:kind/latest-page", siteHandler(async (req, reply) => {
    const kind = (req.params as { kind: string }).kind;
    if (!["daily", "weekly", "monthly"].includes(kind)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "unknown report kind" });
    if (kind !== "daily" && !(await requirePremium(req, reply, "周报和月报"))) return;
    const index = await listReports(kind as ReportKind);
    const report = index[0] ? await loadReport(kind as ReportKind, index[0].key) : null;
    return sendJsonWithEtag(req, reply, { index: reportNavigation(kind as ReportKind, index, report?.key ?? ""), report }, { etagPrefix: "report-latest", cacheControl: kind !== "daily" ? "private, no-store" : "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/site/reports/:kind/navigation/:key", siteHandler(async (req, reply) => {
    const { kind, key } = req.params as { kind: string; key: string };
    if (!["daily", "weekly", "monthly"].includes(kind) || !/^\d{4}-(\d{2}(-\d{2})?|W\d{2})$/.test(key)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "report not found" });
    if (kind !== "daily" && !(await requirePremium(req, reply, "周报和月报"))) return;
    return sendJsonWithEtag(req, reply, { items: await loadReportNavigation(kind as ReportKind, key) }, { etagPrefix: "report-navigation", cacheControl: kind !== "daily" ? "private, no-store" : "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/site/reports/daily/months/:month", siteHandler(async (req, reply) => {
    const { month } = req.params as { month: string };
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "month not found" });
    return sendJsonWithEtag(req, reply, { items: await loadReportMonth("daily", month) }, { etagPrefix: "report-month", cacheControl: "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/site/reports/:kind/:key", siteHandler(async (req, reply) => {
    const { kind, key } = req.params as { kind: string; key: string };
    if (!["daily", "weekly", "monthly"].includes(kind) || !/^\d{4}-(\d{2}(-\d{2})?|W\d{2})$/.test(key)) {
      return sendProblem(req, reply, { status: 404, code: "not_found", detail: "report not found" });
    }
    if (kind !== "daily" && !(await requirePremium(req, reply, "周报和月报"))) return;
    const data = await loadReport(kind as ReportKind, key);
    if (!data) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "report not found", cacheControl: "public, max-age=60" });
    return sendJsonWithEtag(req, reply, data, { etagPrefix: "report", cacheControl: kind !== "daily" ? "private, no-store" : "public, max-age=120, s-maxage=120" });
  }));

  // Markdown export: attachment, 404 when there is nothing to export (same predicate as the button).
  app.get("/items/:id/markdown", siteHandler(async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return reply.code(404).type("text/plain; charset=utf-8").send("Not found");
    const md = await exportMarkdown(id);
    if (!md) return reply.code(404).header("Cache-Control", "public, max-age=60").type("text/plain; charset=utf-8").send("Not found");
    return reply
      .header("Content-Type", "text/markdown; charset=utf-8")
      .header("Content-Disposition", `attachment; filename="${md.filename}"`)
      .header("Cache-Control", "public, max-age=300, s-maxage=300")
      .header("X-Robots-Tag", "noindex")
      .send(md.body);
  }));
}

/** The Codex reset monitor's page data (an optional module, industry/features.ts). */
function registerCodexReset(app: FastifyInstance) {
  app.get("/api/site/codex-reset", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, await loadSiteCodexResetPage(), { etagPrefix: "codex-page", cacheControl: "public, max-age=30, s-maxage=30" });
  }));

  app.get("/api/site/codex-reset/days/:date", siteHandler(async (req, reply) => {
    const { date } = req.params as { date: string };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "date not found" });
    return sendJsonWithEtag(req, reply, await loadSiteCodexResetDay(date), { etagPrefix: "codex-day", cacheControl: "no-store" });
  }));

  // Foreground polling from /codex-reset (every open tab, once a minute): the edge answers the tabs
  // of the same 15 s, and the process reads the database at most every 5 s.
  app.get("/api/site/codex-reset/version", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, await codexVersion.get(), { etagPrefix: "codex-version", cacheControl: "public, max-age=0, s-maxage=15" });
  }));
}
