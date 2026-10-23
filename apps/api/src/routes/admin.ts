// /api/admin/*: queries are GET, creation POST, edits PATCH, business commands POST.
// Every route goes through adminHandler (session + CSRF); manual changes are audited in the modules.
import { readFile } from "node:fs/promises";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { FEATURES } from "@evsir/industry/features";
import { actorOf } from "@evsir/backend/admin/auth";

import { importSelectBenchRun, listSelectBenchRuns, selectBenchRun } from "@evsir/backend/admin/selectbench";
import { modelsOverview, switchModel, batchAssignModelCapabilities } from "@evsir/backend/admin/models";
import { createCatalogModel, createModelProvider, deleteCatalogModel, deleteModelProvider, modelCatalogOverview, updateCatalogModel, updateModelProvider } from "@evsir/backend/admin/model-catalog";

import { contentChain, detachFromFact, listContent, mergeStories, overrideFields, rerun, setManualFeatured, setManualHeadline, setSeoIndexed, setVisibility } from "@evsir/backend/admin/content";
import { banSource, eraseFeedback, feedbackScreenshot, listFeedback, unbanSource, updateFeedback } from "@evsir/backend/admin/feedback";
import { listMonitorEvents, listMonitorPosts, relinkPost, resolveMonitorPost, reviewReceipt, setWithdrawn, updateMonitorEvent } from "@evsir/backend/admin/monitor";
import { releaseReceipt, requeueFailedArticles, resolveDelivery, runsOverview } from "@evsir/backend/admin/runs";
import { getEditorialSelectionPolicy, listBudgets, listTargets, replaceContactQr, setTargetEnabled, updateBudget, updateEditorialSelectionPolicy } from "@evsir/backend/admin/settings";
import { createSource, fetchNow, listSources, previewSource, sourceDetail, updateSource } from "@evsir/backend/admin/sources";
import { sql } from "@evsir/backend/db";
import { graphThreadsOverview, rebuildGraphEvidence, reindexGraphBacklog } from "@evsir/backend/admin/graph-threads";
import { trendsOverview } from "@evsir/backend/admin/trends";
import { deleteTrendReport, listTrendReportsAdmin, requestTrendReport, updateTrendReport } from "@evsir/backend/admin/trend-reports";
import { createMembershipPrice, grantManualMembership, listMemberSubscriptions, listMembers, membershipPaymentOverview, revokeManualMembership, updateMembershipPaymentConfig, updateMembershipPrice } from "@evsir/backend/admin/members";
import { listMembershipPlans, updateMembershipPlan } from "@evsir/backend/admin/membership-plans";
import { createEditorialTag, categoriesOverview, listEditorialTags, updateEditorialTag } from "@evsir/backend/admin/taxonomy";
import { createEntity, listEntities, updateEntity } from "@evsir/backend/admin/entities";
import { dailyReportDetail, deleteDailyReport, generateDailyReport, listDailyReports, searchDailyArticles, updateDailyReport } from "@evsir/backend/admin/daily";
import { listAnalystQueries } from "@evsir/backend/admin/analyst";
import { loadContact } from "@evsir/backend/site/contact";
import { sendProblem } from "../http/respond.ts";
import { adminHandler } from "./admin-auth.ts";

type Q = Record<string, string | undefined>;
const q = (req: FastifyRequest) => req.query as Q;
const body = <T = Record<string, unknown>>(req: FastifyRequest) => (req.body ?? {}) as T;
const param = (req: FastifyRequest, name: string) => (req.params as Record<string, string>)[name]!;
const positiveParam = (req: FastifyRequest, name: string) => {
  const value = Number(param(req, name));
  if (!Number.isSafeInteger(value) || value <= 0) throw Object.assign(new Error("Invalid ID"), { statusCode: 400 });
  return value;
};
const notFound = (req: FastifyRequest, reply: FastifyReply) => sendProblem(req, reply, { status: 404, code: "not_found", detail: "Not found." });
const orNotFound = <T>(req: FastifyRequest, reply: FastifyReply, value: T | null) => (value === null || value === undefined ? notFound(req, reply) : value);
const page = (req: FastifyRequest) => Math.max(1, Number(q(req).page) || 1);

function decodeImage(dataUrl: unknown): Buffer {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/s.exec(String(dataUrl ?? ""));
  if (!m) throw Object.assign(new Error("image must be a PNG, JPEG or WebP data URL"), { statusCode: 400 });
  return Buffer.from(m[2]!, "base64");
}

export function registerAdmin(app: FastifyInstance) {
  // Automotive intelligence management surfaces. Reads use the same publication-backed models as the public site.
  app.get("/api/admin/graph-threads", adminHandler(async (req) => graphThreadsOverview({ q: q(req).q, entity: q(req).entity, thread: q(req).thread })));
  app.post("/api/admin/graph-threads/reindex", adminHandler(async (req, _reply, admin) => reindexGraphBacklog(body(req) as never, actorOf(admin))));
  app.post("/api/admin/graph-threads/rebuild", adminHandler(async (req, _reply, admin) => rebuildGraphEvidence(body(req) as never, actorOf(admin))));
  app.get("/api/admin/trends", adminHandler(async (req) => trendsOverview({ q: q(req).q, slug: q(req).slug })));
  app.get("/api/admin/trend-reports", adminHandler(async (req) => listTrendReportsAdmin({ q: q(req).q, slug: q(req).slug })));
  app.post("/api/admin/trend-reports/generate", adminHandler(async (req, _reply, admin) => requestTrendReport(body(req), actorOf(admin))));
  app.patch("/api/admin/trend-reports/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await updateTrendReport(positiveParam(req, "id"), body(req), actorOf(admin)))));
  app.delete("/api/admin/trend-reports/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await deleteTrendReport(positiveParam(req, "id"), String(body(req).reason ?? ""), actorOf(admin)))));
  app.get("/api/admin/analyst-queries", adminHandler(async (req) => listAnalystQueries({ q: q(req).q, page: page(req) })));
  app.get("/api/admin/categories", adminHandler(async () => categoriesOverview()));
  app.get("/api/admin/tags", adminHandler(async (req) => listEditorialTags({ q: q(req).q, active: q(req).active, page: page(req) })));
  app.post("/api/admin/tags", adminHandler(async (req, _reply, admin) => createEditorialTag(body(req), actorOf(admin))));
  app.patch("/api/admin/tags/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await updateEditorialTag(positiveParam(req, "id"), body(req), actorOf(admin)))));
  app.get("/api/admin/entities", adminHandler(async (req) => listEntities({ q: q(req).q, type: q(req).type, active: q(req).active, page: page(req) })));
  app.post("/api/admin/entities", adminHandler(async (req, _reply, admin) => createEntity(body(req), actorOf(admin))));
  app.patch("/api/admin/entities/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await updateEntity(param(req, "id"), body(req), actorOf(admin)))));

  // Daily reports use the same report/revision tables as the public site. GETs are read-only;
  // generation is a separately confirmed administrator command and does not change worker schedules.
  app.get("/api/admin/reports/daily", adminHandler(async (req) => listDailyReports({ page: page(req) })));
  app.get("/api/admin/reports/daily/articles", adminHandler(async (req) => searchDailyArticles({ q: q(req).q, category: q(req).category, page: page(req) })));
  app.post("/api/admin/reports/daily/generate", adminHandler(async (req, _reply, admin) => generateDailyReport(body(req), actorOf(admin))));
  app.get("/api/admin/reports/daily/:key", adminHandler(async (req, reply) => orNotFound(req, reply, await dailyReportDetail(param(req, "key")))));
  app.put("/api/admin/reports/daily/:key", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await updateDailyReport(param(req, "key"), body(req), actorOf(admin)))));
  app.delete("/api/admin/reports/daily/:key", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await deleteDailyReport(param(req, "key"), String(body(req).reason ?? ""), actorOf(admin)))));

  // Sources (F18)
  app.get("/api/admin/sources", adminHandler(async (req) => {
    const f = q(req);
    return listSources({ q: f.q, kind: f.kind, health: f.health, mode: f.mode, enabled: f.enabled as "true" | "false" | undefined, page: page(req) });
  }));
  app.post("/api/admin/sources", adminHandler(async (req, _reply, admin) => createSource(body(req), actorOf(admin))));
  app.post("/api/admin/sources/preview", adminHandler(async (req) => previewSource(body(req) as never)));
  app.get("/api/admin/sources/:id", adminHandler(async (req, reply) => orNotFound(req, reply, await sourceDetail(param(req, "id")))));
  app.patch("/api/admin/sources/:id", adminHandler(async (req, reply, admin) => {
    const b = body<{ patch: unknown; version: string; reason?: string }>(req);
    return orNotFound(req, reply, await updateSource(param(req, "id"), b, actorOf(admin)));
  }));
  app.post("/api/admin/sources/:id/preview", adminHandler(async (req, reply) => {
    const [s] = await sql`SELECT * FROM sources WHERE id = ${param(req, "id")}`;
    return s ? previewSource(s as never) : notFound(req, reply);
  }));
  app.post("/api/admin/sources/:id/fetch", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await fetchNow(param(req, "id"), actorOf(admin)))));

  // Content and events (F19)
  app.get("/api/admin/content", adminHandler(async (req) => listContent({ ...q(req), page: page(req) })));
  app.get("/api/admin/content/:id", adminHandler(async (req, reply) => orNotFound(req, reply, await contentChain(param(req, "id")))));
  app.post("/api/admin/content/:id/visibility", adminHandler(async (req, _reply, admin) => setVisibility(param(req, "id"), body(req) as never, actorOf(admin))));
  app.post("/api/admin/content/:id/seo", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await setSeoIndexed(param(req, "id"), body(req) as never, actorOf(admin)))));
  app.post("/api/admin/content/:id/override", adminHandler(async (req, _reply, admin) => overrideFields(param(req, "id"), body(req) as never, actorOf(admin))));
  app.post("/api/admin/content/:id/featured", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await setManualFeatured(param(req, "id"), body(req) as never, actorOf(admin)))));
  app.post("/api/admin/content/:id/headline", adminHandler(async (req, reply, admin) => {
    const input = body<{ headline?: unknown; reason?: unknown }>(req);
    if (typeof input.headline !== "boolean" || typeof input.reason !== "string") throw Object.assign(new Error("headline and reason are required"), { statusCode: 400 });
    return orNotFound(req, reply, await setManualHeadline(param(req, "id"), { headline: input.headline, reason: input.reason }, actorOf(admin)));
  }));
  app.post("/api/admin/content/:id/rerun", adminHandler(async (req, reply, admin) => {
    const b = body<{ step: "extract" | "analyze" | "group" }>(req);
    const requestId = String(req.headers["idempotency-key"] ?? "");
    return orNotFound(req, reply, await rerun(param(req, "id"), b.step, requestId, actorOf(admin)));
  }));
  app.post("/api/admin/content/:id/detach", adminHandler(async (req, _reply, admin) => detachFromFact(param(req, "id"), String(body(req).reason ?? ""), actorOf(admin))));
  app.post("/api/admin/stories/merge", adminHandler(async (req, _reply, admin) => {
    const b = body<{ from: number; into: number; reason: string }>(req);
    return mergeStories(Number(b.from), Number(b.into), b.reason, actorOf(admin));
  }));

  // Feedback
  app.get("/api/admin/feedback", adminHandler(async (req) => listFeedback({ status: q(req).status, q: q(req).q, page: page(req) })));
  app.patch("/api/admin/feedback/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await updateFeedback(Number(param(req, "id")), body(req) as never, actorOf(admin)))));
  app.post("/api/admin/feedback/:id/erase", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await eraseFeedback(Number(param(req, "id")), String(body(req).reason ?? ""), actorOf(admin)))));
  app.get("/api/admin/feedback/:id/screenshot", adminHandler(async (req, reply) => {
    const file = await feedbackScreenshot(Number(param(req, "id")));
    const data = file ? await readFile(file).catch(() => null) : null;
    if (!data) return notFound(req, reply);
    const ext = file!.split(".").pop();
    return reply.type(ext === "jpeg" || ext === "jpg" ? "image/jpeg" : `image/${ext}`).send(data);
  }));
  app.post("/api/admin/feedback-bans", adminHandler(async (req, reply, admin) => {
    const b = body<{ sourceHash: string; reason: string }>(req);
    await banSource(b.sourceHash, b.reason, actorOf(admin));
    return reply.code(204).send();
  }));
  app.delete("/api/admin/feedback-bans/:hash", adminHandler(async (req, reply, admin) => {
    await unbanSource(param(req, "hash"), actorOf(admin));
    return reply.code(204).send();
  }));

  // Runs (F20)
  app.get("/api/admin/runs", adminHandler(async () => runsOverview()));
  app.post("/api/admin/receipts/:id/release", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await releaseReceipt(Number(param(req, "id")), body(req) as never, actorOf(admin)))));
  app.post("/api/admin/deliveries/:id/resolve", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await resolveDelivery(Number(param(req, "id")), body(req) as never, actorOf(admin)))));
  app.post("/api/admin/processing/requeue", adminHandler(async (req, _reply, admin) => requeueFailedArticles(body(req) as never, actorOf(admin))));

  // Reader memberships and payment configuration.
  app.get("/api/admin/members", adminHandler(async (req) => listMembers({ ...q(req), page: page(req) })));
  app.post("/api/admin/members/:id/grant", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await grantManualMembership(positiveParam(req, "id"), body(req), actorOf(admin)))));
  app.post("/api/admin/members/:id/revoke", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await revokeManualMembership(positiveParam(req, "id"), String(body(req).reason ?? ""), actorOf(admin)))));
  app.get("/api/admin/member-subscriptions", adminHandler(async (req) => listMemberSubscriptions({ q: q(req).q, status: q(req).status, page: page(req) })));
  app.get("/api/admin/membership/plans", adminHandler(async () => listMembershipPlans()));
  app.put("/api/admin/membership/plans/:plan", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await updateMembershipPlan(param(req, "plan"), body(req), actorOf(admin)))));
  app.get("/api/admin/membership/config", adminHandler(async () => membershipPaymentOverview()));
  app.put("/api/admin/membership/config", adminHandler(async (req, _reply, admin) => updateMembershipPaymentConfig(body(req), actorOf(admin))));
  app.post("/api/admin/membership/prices", adminHandler(async (req, _reply, admin) => createMembershipPrice(body(req), actorOf(admin))));
  app.patch("/api/admin/membership/prices/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await updateMembershipPrice(positiveParam(req, "id"), body(req), actorOf(admin)))));

  if (FEATURES.codexResetMonitor) {
    // Reset monitor corrections (F12)
    app.get("/api/admin/monitor/events", adminHandler(async (req) => listMonitorEvents({ withdrawn: q(req).withdrawn === "1" })));
    app.get("/api/admin/monitor/posts", adminHandler(async (req) => listMonitorPosts({ filter: q(req).filter as never, page: page(req) })));
    app.patch("/api/admin/monitor/events/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await updateMonitorEvent(param(req, "id"), body(req) as never, actorOf(admin)))));
    app.post("/api/admin/monitor/events/:id/receipt-review", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await reviewReceipt(param(req, "id"), body(req) as never, actorOf(admin)))));
    app.post("/api/admin/monitor/events/:id/withdrawn", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await setWithdrawn(param(req, "id"), body(req) as never, actorOf(admin)))));
    app.post("/api/admin/monitor/relink", adminHandler(async (req, _reply, admin) => relinkPost(body(req) as never, actorOf(admin))));
    app.post("/api/admin/monitor/posts/:id/resolve", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await resolveMonitorPost(param(req, "id"), body(req) as never, actorOf(admin)))));
  }

  // Settings
  app.get("/api/admin/settings", adminHandler(async () => ({ contact: await loadContact(), targets: await listTargets(), budgets: await listBudgets(), selectionPolicy: await getEditorialSelectionPolicy() })));
  app.put("/api/admin/selection-policy", adminHandler(async (req, _reply, admin) => updateEditorialSelectionPolicy(body(req) as never, actorOf(admin))));
  app.post("/api/admin/settings/contact-qr", adminHandler(async (req, _reply, admin) => {
    const b = body<{ slot: "wechatQr" | "feishuQr"; image: string }>(req);
    return replaceContactQr({ slot: b.slot, data: decodeImage(b.image) }, actorOf(admin));
  }));
  app.post("/api/admin/notify-targets/:key", adminHandler(async (req, reply, admin) => {
    const b = body<{ enabled: boolean; reason: string }>(req);
    return orNotFound(req, reply, await setTargetEnabled(param(req, "key"), !!b.enabled, b.reason, actorOf(admin)));
  }));
  app.put("/api/admin/budgets/:service", adminHandler(async (req, _reply, admin) => updateBudget(param(req, "service"), body(req) as never, actorOf(admin))));


  // Models and evaluation (F20)
  app.get("/api/admin/models", adminHandler(async (req) => modelsOverview(Math.min(90, Number(q(req).days) || 7))));
  app.get("/api/admin/model-catalog", adminHandler(async () => modelCatalogOverview()));
  app.post("/api/admin/model-catalog/providers", adminHandler(async (req, _reply, admin) => createModelProvider(body(req), actorOf(admin))));
  app.patch("/api/admin/model-catalog/providers/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await updateModelProvider(param(req, "id"), body(req), actorOf(admin)))));
  app.delete("/api/admin/model-catalog/providers/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await deleteModelProvider(param(req, "id"), String(body<{ reason?: string }>(req).reason ?? ""), actorOf(admin)))));
  app.post("/api/admin/model-catalog/models", adminHandler(async (req, _reply, admin) => createCatalogModel(body(req), actorOf(admin))));
  app.patch("/api/admin/model-catalog/models/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await updateCatalogModel(param(req, "id"), body(req), actorOf(admin)))));
  app.delete("/api/admin/model-catalog/models/:id", adminHandler(async (req, reply, admin) => orNotFound(req, reply, await deleteCatalogModel(param(req, "id"), String(body<{ reason?: string }>(req).reason ?? ""), actorOf(admin)))));
  app.post("/api/admin/models/batch-assign", adminHandler(async (req, _reply, admin) => {
    const b = body<{ model: string; capabilities: string[]; reason: string }>(req);
    return batchAssignModelCapabilities(String(b.model ?? ""), Array.isArray(b.capabilities) ? b.capabilities : [], String(b.reason ?? ""), actorOf(admin));
  }));
  app.post("/api/admin/models/:capability", adminHandler(async (req, _reply, admin) => {
    const b = body<{ model: string | null; reason: string }>(req);
    return switchModel(param(req, "capability"), b.model ?? null, String(b.reason ?? ""), actorOf(admin));
  }));

  // SelectBench
  app.get("/api/admin/selectbench", adminHandler(async () => ({ runs: await listSelectBenchRuns() })));
  app.get("/api/admin/selectbench/:id", adminHandler(async (req, reply) => {
    const f = q(req);
    return orNotFound(req, reply, await selectBenchRun(param(req, "id"), { model: f.model, outcome: f.outcome, stratum: f.stratum, disagree: f.disagree === "1" }));
  }));
  app.post("/api/admin/selectbench/import", adminHandler(async (req, _reply, admin) => {
    const b = body<{ label: string; report: unknown }>(req);
    return importSelectBenchRun(b.report, String(b.label || "导入的对比运行"), actorOf(admin));
  }));

  // Attention counts for the navigation.
  app.get("/api/admin/nav-counts", adminHandler(async () => {
    const [c] = await sql<Record<string, number>[]>`
      SELECT (SELECT count(*)::int FROM feedback WHERE status = 'new') AS feedback,
             (SELECT count(*)::int FROM sources WHERE enabled AND health = 'failing') AS sources,
             (SELECT count(*)::int FROM receipts WHERE status = 'unknown') + (SELECT count(*)::int FROM deliveries WHERE status = 'unknown') AS runs,
             (SELECT count(*)::int FROM monitor_posts WHERE (recognition->>'needsReview')::boolean IS TRUE AND (recognition->>'reviewed')::boolean IS NOT TRUE AND processed_at > now() - interval '7 days')
               + (SELECT count(*)::int FROM monitor_posts WHERE processed_at IS NULL AND collected_at < now() - interval '20 minutes') AS monitor`;
    return c;
  }));

  // Audit trail
  app.get("/api/admin/audit", adminHandler(async (req) => {
    const f = q(req);
    const rows = await sql`
      SELECT id, created_at, actor, action, subject, reason, before, after FROM audit_log
      WHERE (${f.subject ?? null}::text IS NULL OR subject = ${f.subject ?? null}) AND (${f.action ?? null}::text IS NULL OR action LIKE ${`${f.action ?? ""}%`})
      ORDER BY created_at DESC LIMIT 100 OFFSET ${(page(req) - 1) * 100}`;
    return { page: page(req), rows };
  }));
}
