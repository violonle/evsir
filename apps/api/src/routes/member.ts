import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { isCategoryKey } from "@evsir/contracts/taxonomy";
import {
  createReaderSession,
  hashReaderPassword,
  readerCookie,
  readerPrincipal,
  READER_SESSION_SECONDS,
  verifyReaderPassword,
} from "@evsir/backend/accounts/auth";
import { membershipPlanSettings, readerMembership } from "@evsir/backend/accounts/membership";
import { config } from "@evsir/backend/config";
import { sql } from "@evsir/backend/db";
import { listedCondition, selectedCondition, API_ITEM_COLUMNS, API_ITEM_FROM } from "@evsir/backend/publication/items";
import { loadStoryDetail, resolveStory } from "@evsir/backend/publication/stories";
import { loadReport } from "@evsir/backend/publication/reports";
import { castTrendVote, createIndustryOpinion, toggleIndustryOpinionInteraction } from "@evsir/backend/publication/opinions";
import { activateNewsletter, setReaderNewsletter, unsubscribeNewsletterByToken } from "@evsir/backend/accounts/newsletter";
import { BeehiivError } from "@evsir/backend/providers/beehiiv";
import { sendProblem } from "../http/respond.ts";

const AUTH_LIMIT = 10;
const WINDOW_MS = 15 * 60_000;
const attempts = new Map<string, number[]>();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function secureCookie() { return config.siteUrl.startsWith("https://"); }
function newsletterCookie(token: string, maxAge: number) { return `evsir2_newsletter=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookie() ? "; Secure" : ""}`; }

function sameOrigin(req: FastifyRequest): boolean {
  const origin = req.headers.origin;
  const fetchSite = req.headers["sec-fetch-site"];
  if (fetchSite === "cross-site") return false;
  if (!origin) return fetchSite === undefined || fetchSite === "same-origin" || fetchSite === "none";
  try {
    const expected = new URL(`${req.protocol}://${req.headers.host}`).origin;
    return new URL(origin).origin === expected;
  } catch {
    return false;
  }
}

function limited(key: string): boolean {
  const now = Date.now();
  if (attempts.size > 5000) attempts.clear();
  const recent = (attempts.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  recent.push(now);
  attempts.set(key, recent);
  return recent.length > AUTH_LIMIT;
}

function emailOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && emailPattern.test(email) ? email : null;
}

function stringField(value: unknown, max = 80): string | null {
  if (value === null || value === "") return null;
  return typeof value === "string" ? value.trim().slice(0, max) || null : null;
}

function opinionKey(readerId: number | null, supplied: unknown): string | null {
  if (readerId !== null) return String(readerId);
  const key = typeof supplied === "string" ? supplied.trim() : "";
  return /^anon-[a-z0-9_-]{6,80}$/i.test(key) ? key : null;
}

type ResourceBookmarkKind = "story" | "daily";

async function publicResourceBookmark(kind: string, id: string): Promise<{ kind: ResourceBookmarkKind; id: string } | null> {
  if (kind === "daily" && /^\d{4}-\d{2}-\d{2}$/.test(id)) {
    return await loadReport("daily", id) ? { kind: "daily", id } : null;
  }
  if (kind !== "story" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const lookup = await resolveStory(id);
  const canonicalId = lookup.kind === "found" ? lookup.publicId : lookup.kind === "merged" ? lookup.target : null;
  if (!canonicalId) return null;
  const canonical = await resolveStory(canonicalId);
  if (canonical.kind !== "found" || !(await loadStoryDetail(canonical.storyId))) return null;
  return { kind: "story", id: canonical.publicId };
}

function requireCsrf(req: FastifyRequest, reply: Parameters<typeof sendProblem>[1], csrf: string): boolean {
  if (!sameOrigin(req)) {
    sendProblem(req, reply, { status: 403, code: "cross_origin", detail: "This request must come from this site." });
    return false;
  }
  if (req.headers["x-csrf-token"] !== csrf) {
    sendProblem(req, reply, { status: 403, code: "csrf_failed", detail: "Refresh the page and try again." });
    return false;
  }
  return true;
}

function bodyOf(req: FastifyRequest): Record<string, unknown> {
  return req.body && typeof req.body === "object" ? req.body as Record<string, unknown> : {};
}

export function registerMember(app: FastifyInstance) {
  app.get("/api/member/settings", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    const [profile] = await sql<{ chinese_id: string | null; city: string | null; industry: string | null; position: string | null }[]>`
      SELECT chinese_id, city, industry, position FROM reader_users WHERE id = ${reader.id}`;
    const interests = await sql<{ category: string }[]>`SELECT category FROM reader_interests WHERE reader_id = ${reader.id} ORDER BY category`;
    const [newsletter] = await sql<{ status: string }[]>`SELECT status FROM newsletter_subscribers WHERE reader_id = ${reader.id} ORDER BY updated_at DESC LIMIT 1`;
    return { reader: { id: reader.id, email: reader.email, displayName: reader.displayName, chineseId: reader.chineseId, ...profile }, membership: await readerMembership(reader.id), interests: interests.map((row) => row.category), newsletterStatus: newsletter?.status ?? "unsubscribed", csrf: reader.csrf };
  });

  app.patch("/api/member/settings", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    if (!requireCsrf(req, reply, reader.csrf)) return;
    const body = bodyOf(req);
    const interests = Array.isArray(body.interests) ? [...new Set(body.interests.filter(isCategoryKey))] : null;
    const displayName = stringField(body.displayName);
    const city = stringField(body.city);
    const industry = stringField(body.industry);
    const position = stringField(body.position);
    let newsletterStatus: string | undefined;
    await sql.begin(async (tx) => {
      await tx`UPDATE reader_users SET display_name = ${displayName}, city = ${city}, industry = ${industry}, position = ${position}, updated_at = now() WHERE id = ${reader.id}`;
      if (interests) {
        await tx`DELETE FROM reader_interests WHERE reader_id = ${reader.id}`;
        if (interests.length) await tx`INSERT INTO reader_interests (reader_id, category) SELECT ${reader.id}, value FROM unnest(${interests}::text[]) AS value ON CONFLICT DO NOTHING`;
      }
    });
    if (body.newsletterStatus === "active" || body.newsletterStatus === "unsubscribed") {
      try {
        const subscription = await setReaderNewsletter(reader.id, reader.email, body.newsletterStatus);
        newsletterStatus = subscription.status;
      } catch (error) {
        if (error instanceof BeehiivError) return sendProblem(req, reply, { status: 503, code: "newsletter_unavailable", detail: "邮件订阅服务暂时不可用，请稍后重试。" });
        throw error;
      }
    }
    return { ok: true, ...(newsletterStatus ? { newsletterStatus } : {}) };
  });

  app.post("/api/member/password", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    if (!requireCsrf(req, reply, reader.csrf)) return;
    if (limited(`password:${reader.id}`)) return sendProblem(req, reply, { status: 429, code: "rate_limited", detail: "尝试次数过多，请稍后重试。", retryAfter: 900 });
    const body = bodyOf(req);
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (newPassword.length < 6) return sendProblem(req, reply, { status: 400, code: "invalid_password", detail: "新密码至少需要 6 个字符。" });
    const [row] = await sql<{ password_hash: string }[]>`SELECT password_hash FROM reader_users WHERE id = ${reader.id}`;
    if (!row || !(await verifyReaderPassword(currentPassword, row.password_hash))) return sendProblem(req, reply, { status: 400, code: "incorrect_password", detail: "当前密码不正确。" });
    const passwordHash = await hashReaderPassword(newPassword);
    await sql.begin(async (tx) => {
      await tx`UPDATE reader_users SET password_hash = ${passwordHash}, updated_at = now() WHERE id = ${reader.id}`;
      await tx`DELETE FROM reader_sessions WHERE reader_id = ${reader.id}`;
    });
    const session = await createReaderSession(reader.id, reader.email, req.headers["user-agent"]);
    reply.header("Set-Cookie", readerCookie(session.token, READER_SESSION_SECONDS, secureCookie()));
    return { ok: true, csrf: session.csrf };
  });

  app.get("/api/member/watchlists", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    const watchlists = await sql<Array<{ id: number; kind: string; term: string; created_at: Date; matches: Array<{ id: string; title: string; summary: string | null; timelineAt: string }> }>>`
      SELECT w.id, w.kind, w.term, w.created_at,
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object('id', m.article_id, 'title', m.title, 'summary', m.summary, 'timelineAt', m.timeline_at))
          FROM (
            SELECT p.article_id, p.title, p.summary, p.timeline_at
            FROM publications p
            WHERE ${selectedCondition(new Date())} AND (
              p.tags @> ARRAY[w.term]::text[] OR strpos(lower(p.title), lower(w.term)) > 0 OR strpos(lower(coalesce(p.summary, '')), lower(w.term)) > 0
            )
            ORDER BY p.timeline_at DESC, p.article_id DESC LIMIT 5
          ) m
        ), '[]'::jsonb) AS matches
      FROM reader_watchlist_items w
      WHERE w.reader_id = ${reader.id}
      ORDER BY w.created_at DESC`;
    const planSettings = await membershipPlanSettings(reader.plan);
    return {
      watchlists: watchlists.map((item) => ({ id: item.id, kind: item.kind, term: item.term, createdAt: item.created_at.toISOString(), matches: item.matches })),
      plan: reader.plan,
      limit: planSettings.watchlistLimit,
    };
  });

  app.post("/api/member/watchlists", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    if (!requireCsrf(req, reply, reader.csrf)) return;
    const body = bodyOf(req);
    const kind = body.kind;
    const term = typeof body.term === "string" ? body.term.trim().replace(/\s+/g, " ").slice(0, 80) : "";
    if (kind !== "entity" && kind !== "topic" && kind !== "keyword") return sendProblem(req, reply, { status: 400, code: "invalid_watchlist_kind", detail: "选择公司/主体、话题或关键词。" });
    if (term.length < 2) return sendProblem(req, reply, { status: 400, code: "invalid_watchlist_term", detail: "观察词至少需要 2 个字符。" });
    const result = await sql.begin(async (tx) => {
      const [account] = await tx<Array<{ premium: boolean }>>`
        SELECT (
          EXISTS (SELECT 1 FROM reader_manual_memberships g WHERE g.reader_id = u.id AND g.revoked_at IS NULL AND g.starts_at <= now() AND (g.expires_at IS NULL OR g.expires_at > now()))
          OR EXISTS (SELECT 1 FROM reader_subscriptions s WHERE s.reader_id = u.id AND s.status IN ('active', 'trialing', 'past_due') AND s.current_period_end IS NOT NULL AND s.current_period_end > now())
        ) AS premium FROM reader_users u WHERE u.id = ${reader.id} FOR UPDATE`;
      if (!account) return { kind: "missing" as const };
      const plan = account.premium ? "premium" : "free";
      const [settings] = await tx<Array<{ watchlist_limit: number | null }>>`
        SELECT watchlist_limit FROM membership_plan_settings WHERE plan = ${plan}`;
      if (!settings) throw new Error(`Membership plan settings are missing for ${plan}`);
      if (settings.watchlist_limit !== null) {
        const [count] = await tx<Array<{ n: number }>>`SELECT count(*)::int AS n FROM reader_watchlist_items WHERE reader_id = ${reader.id}`;
        if (Number(count?.n ?? 0) >= settings.watchlist_limit) return { kind: "limit" as const, limit: settings.watchlist_limit };
      }
      const [item] = await tx<Array<{ id: number }>>`
        INSERT INTO reader_watchlist_items (reader_id, kind, term) VALUES (${reader.id}, ${kind}, ${term})
        ON CONFLICT DO NOTHING RETURNING id`;
      return item ? { kind: "created" as const, id: item.id } : { kind: "duplicate" as const };
    });
    if (result.kind === "limit") return sendProblem(req, reply, { status: 409, code: "membership_limit_reached", detail: `当前方案最多保存 ${result.limit} 项观察内容。` });
    if (result.kind === "duplicate") return sendProblem(req, reply, { status: 409, code: "watchlist_duplicate", detail: "这项内容已经在观察清单中。" });
    if (result.kind === "missing") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "账户不存在。" });
    return reply.code(201).send({ id: result.id });
  });

  app.delete("/api/member/watchlists/:id", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    if (!requireCsrf(req, reply, reader.csrf)) return;
    const rawId = (req.params as { id: string }).id;
    if (!/^\d+$/.test(rawId)) return sendProblem(req, reply, { status: 400, code: "invalid_id", detail: "无效的观察项编号。" });
    await sql`DELETE FROM reader_watchlist_items WHERE id = ${Number(rawId)} AND reader_id = ${reader.id}`;
    return { ok: true };
  });

  app.get("/api/member/bookmarks", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    const rows = await sql<{ id: string; title: string; summary: string | null; source_name: string; published_at: Date | null; discovered_at: Date; saved_at: Date }[]>`
      SELECT ${API_ITEM_COLUMNS}, b.created_at AS saved_at
      ${API_ITEM_FROM}
      JOIN reader_bookmarks b ON b.article_id = p.article_id
      WHERE b.reader_id = ${reader.id} AND ${listedCondition(new Date())} AND p.eligible
      ORDER BY b.created_at DESC LIMIT 500`;
    const ids = await sql<{ article_id: string }[]>`SELECT article_id FROM reader_bookmarks WHERE reader_id = ${reader.id} ORDER BY created_at DESC LIMIT 500`;
    const resources = await sql<{ resource_kind: ResourceBookmarkKind; resource_id: string; created_at: Date }[]>`
      SELECT resource_kind, resource_id, created_at FROM reader_resource_bookmarks
      WHERE reader_id = ${reader.id} ORDER BY created_at DESC LIMIT 500`;
    const savedResources = await Promise.all(resources.map(async (row) => {
      if (row.resource_kind === "daily") {
        const report = await loadReport("daily", row.resource_id);
        return report ? {
          kind: "daily" as const,
          id: row.resource_id,
          bookmarkId: `daily:${row.resource_id}`,
          title: report.title || `汽车日报 ${report.key}`,
          summary: report.overview ?? report.lead?.leadParagraph ?? null,
          sourceName: "汽车日报",
          publishedAt: report.generatedAt,
          savedAt: row.created_at.toISOString(),
          href: `/daily/${report.key}`,
        } : null;
      }
      const saved = await publicResourceBookmark("story", row.resource_id);
      if (!saved) return null;
      const lookup = await resolveStory(saved.id);
      if (lookup.kind !== "found") return null;
      const story = await loadStoryDetail(lookup.storyId);
      return story ? {
        kind: "story" as const,
        id: saved.id,
        bookmarkId: `story:${saved.id}`,
        title: story.title,
        summary: story.digest ?? story.summary ?? story.excerpt?.text ?? null,
        sourceName: `${story.sourceCount} 个报道来源`,
        publishedAt: story.latestAt ?? story.firstReportAt ?? "",
        savedAt: row.created_at.toISOString(),
        href: `/story/${story.publicId}`,
      } : null;
    }));
    return {
      bookmarks: rows.map((row) => ({ kind: "article" as const, id: row.id, bookmarkId: row.id, title: row.title, summary: row.summary, sourceName: row.source_name, publishedAt: row.published_at?.toISOString() ?? row.discovered_at.toISOString(), savedAt: row.saved_at.toISOString(), href: `/items/${row.id}` })),
      resources: savedResources.filter((resource) => resource !== null),
      ids: ids.map((row) => row.article_id),
    };
  });

  app.get("/api/member/bookmark-ids", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    const [ids, resources] = await Promise.all([
      sql<{ article_id: string }[]>`SELECT article_id FROM reader_bookmarks WHERE reader_id = ${reader.id} ORDER BY created_at DESC LIMIT 500`,
      sql<{ resource_kind: ResourceBookmarkKind; resource_id: string }[]>`SELECT resource_kind, resource_id FROM reader_resource_bookmarks WHERE reader_id = ${reader.id} ORDER BY created_at DESC LIMIT 500`,
    ]);
    return { ids: [...ids.map((row) => row.article_id), ...resources.map((row) => `${row.resource_kind}:${row.resource_id}`)] };
  });

  app.post("/api/member/bookmarks/import", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    if (!requireCsrf(req, reply, reader.csrf)) return;
    const body = bodyOf(req);
    const rawIds = body.articles;
    const rawResources = body.resources;
    if (!Array.isArray(rawIds) || !Array.isArray(rawResources) || rawIds.length + rawResources.length > 500) return sendProblem(req, reply, { status: 400, code: "invalid_bookmarks", detail: "导入文件最多包含 500 条收藏内容。" });
    const ids = [...new Set(rawIds.filter((value): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value)))];
    const inserted = await sql<{ article_id: string }[]>`
      INSERT INTO reader_bookmarks (reader_id, article_id)
      SELECT ${reader.id}, p.article_id FROM publications p
      WHERE p.article_id = ANY(${ids}::text[]) AND ${listedCondition(new Date())} AND p.eligible
      ON CONFLICT DO NOTHING RETURNING article_id`;
    let savedResources = 0;
    for (const value of rawResources) {
      if (!value || typeof value !== "object") continue;
      const row = value as { kind?: unknown; id?: unknown };
      if (typeof row.kind !== "string" || typeof row.id !== "string") continue;
      const resource = await publicResourceBookmark(row.kind, row.id);
      if (!resource) continue;
      const added = await sql<{ resource_id: string }[]>`
        INSERT INTO reader_resource_bookmarks (reader_id, resource_kind, resource_id)
        VALUES (${reader.id}, ${resource.kind}, ${resource.id}) ON CONFLICT DO NOTHING RETURNING resource_id`;
      savedResources += added.length;
    }
    return { added: inserted.length + savedResources, skipped: Math.max(0, rawIds.length + rawResources.length - inserted.length - savedResources) };
  });

  app.post("/api/member/bookmarks/:id", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    if (!requireCsrf(req, reply, reader.csrf)) return;
    const id = (req.params as { id: string }).id;
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return sendProblem(req, reply, { status: 400, code: "invalid_id", detail: "无效的内容编号。" });
    const [exists] = await sql<{ id: string }[]>`SELECT p.article_id AS id FROM publications p WHERE p.article_id = ${id} AND ${listedCondition(new Date())} AND p.eligible`;
    if (!exists) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "该内容当前不可收藏。" });
    await sql`INSERT INTO reader_bookmarks (reader_id, article_id) VALUES (${reader.id}, ${id}) ON CONFLICT DO NOTHING`;
    return { ok: true };
  });

  app.delete("/api/member/bookmarks/:id", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    if (!requireCsrf(req, reply, reader.csrf)) return;
    const id = (req.params as { id: string }).id;
    await sql`DELETE FROM reader_bookmarks WHERE reader_id = ${reader.id} AND article_id = ${id}`;
    return { ok: true };
  });

  app.post("/api/member/resource-bookmarks/:kind/:id", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    if (!requireCsrf(req, reply, reader.csrf)) return;
    const { kind, id } = req.params as { kind: string; id: string };
    const resource = await publicResourceBookmark(kind, id);
    if (!resource) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "该内容当前不可收藏。" });
    await sql`INSERT INTO reader_resource_bookmarks (reader_id, resource_kind, resource_id) VALUES (${reader.id}, ${resource.kind}, ${resource.id}) ON CONFLICT DO NOTHING`;
    return { ok: true };
  });

  app.delete("/api/member/resource-bookmarks/:kind/:id", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录。" });
    if (!requireCsrf(req, reply, reader.csrf)) return;
    const { kind, id } = req.params as { kind: string; id: string };
    if ((kind === "story" && !/^[0-9a-f-]{36}$/i.test(id)) || (kind === "daily" && !/^\d{4}-\d{2}-\d{2}$/.test(id)) || !["story", "daily"].includes(kind)) {
      return sendProblem(req, reply, { status: 400, code: "invalid_resource_id", detail: "无效的收藏编号。" });
    }
    await sql`DELETE FROM reader_resource_bookmarks WHERE reader_id = ${reader.id} AND resource_kind = ${kind} AND resource_id = ${id}`;
    if (kind === "story") {
      const target = await publicResourceBookmark(kind, id);
      if (target && target.id !== id) await sql`DELETE FROM reader_resource_bookmarks WHERE reader_id = ${reader.id} AND resource_kind = ${kind} AND resource_id = ${target.id}`;
    }
    return { ok: true };
  });

  app.post("/api/opinions", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!sameOrigin(req)) return sendProblem(req, reply, { status: 403, code: "cross_origin", detail: "This request must come from this site." });
    const reader = await readerPrincipal(req.headers.cookie);
    if (reader && !requireCsrf(req, reply, reader.csrf)) return;
    const body = bodyOf(req);
    const userKey = opinionKey(reader?.id ?? null, req.headers["x-user-key"]);
    if (!userKey) return sendProblem(req, reply, { status: 400, code: "opinion_identity_required", detail: "请刷新页面后再发表观点。" });
    if (limited(`opinion:${userKey}`)) return sendProblem(req, reply, { status: 429, code: "rate_limited", detail: "发表过于频繁，请稍后重试。", retryAfter: 900 });
    const articleId = typeof body.signalId === "string" ? body.signalId.trim() : "";
    const content = typeof body.content === "string" ? body.content.trim() : "";
    const industryTag = typeof body.industryTag === "string" ? body.industryTag.trim() : "";
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(articleId) || !content || content.length > 200 || !industryTag) {
      return sendProblem(req, reply, { status: 400, code: "invalid_opinion", detail: "请选择产业情绪并填写 1–200 字的观点。" });
    }
    const userLabel = reader
      ? reader.chineseId?.trim() || reader.displayName?.trim() || "EVSir用户"
      : stringField(body.userLabel, 80) || "EVSir游客";
    const result = await createIndustryOpinion({ articleId, userKey, userLabel, industryTag, content });
    if (result.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "内容不存在或已下架。" });
    if (result.kind === "rate_limited") return sendProblem(req, reply, { status: 429, code: "rate_limited", detail: "发表过于频繁，请稍后重试。", retryAfter: 900 });
    if (result.kind === "invalid_tag") return sendProblem(req, reply, { status: 400, code: "invalid_industry_tag", detail: "请选择有效的产业情绪。" });
    if (result.kind === "empty") return sendProblem(req, reply, { status: 400, code: "empty_opinion", detail: "请输入行业观点。" });
    return reply.code(201).send({ success: true, opinion: { ...result, insightCount: 0, agreeCount: 0, disagreeCount: 0, userInteractions: [] } });
  });

  app.post("/api/opinions/interact", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!sameOrigin(req)) return sendProblem(req, reply, { status: 403, code: "cross_origin", detail: "This request must come from this site." });
    const reader = await readerPrincipal(req.headers.cookie);
    if (reader && !requireCsrf(req, reply, reader.csrf)) return;
    const userKey = opinionKey(reader?.id ?? null, bodyOf(req).userKey ?? req.headers["x-user-key"]);
    if (!userKey) return sendProblem(req, reply, { status: 400, code: "opinion_identity_required", detail: "请刷新页面后再试。" });
    if (limited(`opinion-interact:${userKey}`)) return sendProblem(req, reply, { status: 429, code: "rate_limited", detail: "互动过于频繁，请稍后重试。", retryAfter: 900 });
    const body = bodyOf(req);
    const opinionId = typeof body.opinionId === "string" && /^\d+$/.test(body.opinionId) ? Number(body.opinionId) : Number(body.opinionId);
    if (!Number.isSafeInteger(opinionId) || opinionId <= 0 || typeof body.type !== "string") {
      return sendProblem(req, reply, { status: 400, code: "invalid_interaction", detail: "观点互动参数无效。" });
    }
    const result = await toggleIndustryOpinionInteraction({ opinionId, userKey, action: body.type });
    if (result.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "找不到这条行业观点。" });
    if (result.kind === "invalid_action") return sendProblem(req, reply, { status: 400, code: "invalid_interaction", detail: "不支持这种互动方式。" });
    return { success: true, active: result.active };
  });

  app.post("/api/opinions/trend-vote", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!sameOrigin(req)) return sendProblem(req, reply, { status: 403, code: "cross_origin", detail: "This request must come from this site." });
    const reader = await readerPrincipal(req.headers.cookie);
    if (reader && !requireCsrf(req, reply, reader.csrf)) return;
    const body = bodyOf(req);
    const userKey = opinionKey(reader?.id ?? null, req.headers["x-user-key"]);
    if (!userKey) return sendProblem(req, reply, { status: 400, code: "vote_identity_required", detail: "请刷新页面后再投票。" });
    if (limited(`trend-vote:${userKey}`)) return sendProblem(req, reply, { status: 429, code: "rate_limited", detail: "操作过于频繁，请稍后重试。", retryAfter: 900 });
    const articleId = typeof body.signalId === "string" ? body.signalId.trim() : "";
    const option = typeof body.optionId === "string" ? body.optionId.trim() : "";
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(articleId) || !option || option.length > 80) {
      return sendProblem(req, reply, { status: 400, code: "invalid_vote", detail: "投票选项无效。" });
    }
    const result = await castTrendVote({ articleId, userKey, option });
    if (result.kind === "not_found") return sendProblem(req, reply, { status: 404, code: "not_found", detail: "内容不存在或投票已关闭。" });
    if (result.kind === "invalid_option") return sendProblem(req, reply, { status: 400, code: "invalid_vote", detail: "该投票选项已不可用，请刷新页面。" });
    if (result.kind === "change_limit") return reply.code(409).send({ success: false, maxChangesReached: true });
    return { success: true, ...result.state };
  });

  app.post("/api/newsletter/subscribe", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!sameOrigin(req)) return sendProblem(req, reply, { status: 403, code: "cross_origin", detail: "This request must come from this site." });
    if (limited(`newsletter:${req.ip}`)) return sendProblem(req, reply, { status: 429, code: "rate_limited", detail: "提交次数过多，请稍后重试。", retryAfter: 900 });
    const email = emailOf(bodyOf(req).email);
    if (!email) return sendProblem(req, reply, { status: 400, code: "invalid_email", detail: "请输入有效邮箱。" });
    const reader = await readerPrincipal(req.headers.cookie);
    const manageToken = randomBytes(32).toString("base64url");
    try {
      const result = await activateNewsletter(email, reader?.id ?? null, manageToken);
      if (!result.alreadySubscribed) reply.header("Set-Cookie", newsletterCookie(manageToken, 31_536_000));
      return { subscribed: true, alreadySubscribed: result.alreadySubscribed, status: result.status, deliveryConfigured: result.deliveryConfigured };
    } catch (error) {
      if (error instanceof BeehiivError) {
        return reply.header("Set-Cookie", newsletterCookie(manageToken, 31_536_000)).code(503).send({ detail: "邮件订阅服务暂时不可用，请稍后重试。" });
      }
      if ((error as { code?: string }).code === "23505") return { subscribed: true, alreadySubscribed: true };
      throw error;
    }
  });

  app.post("/api/newsletter/unsubscribe", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!sameOrigin(req)) return sendProblem(req, reply, { status: 403, code: "cross_origin", detail: "This request must come from this site." });
    const cookie = (req.headers.cookie ?? "").split(";").map((part) => part.trim()).find((part) => part.startsWith("evsir2_newsletter="))?.slice("evsir2_newsletter=".length);
    let token = "";
    try { token = cookie ? decodeURIComponent(cookie) : ""; } catch { token = ""; }
    if (!token) return sendProblem(req, reply, { status: 401, code: "newsletter_manage_required", detail: "请登录账户后从邮件订阅设置退订。" });
    try {
      const unsubscribed = await unsubscribeNewsletterByToken(token);
      if (!unsubscribed) return sendProblem(req, reply, { status: 404, code: "newsletter_not_found", detail: "找不到可管理的订阅。" });
    } catch (error) {
      if (error instanceof BeehiivError) return sendProblem(req, reply, { status: 503, code: "newsletter_unavailable", detail: "邮件订阅服务暂时不可用，请稍后重试。" });
      throw error;
    }
    reply.header("Set-Cookie", newsletterCookie("", 0));
    return { unsubscribed: true };
  });
}
