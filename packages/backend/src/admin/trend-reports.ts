import { z } from "zod";
import { TrendReportContentSchema } from "@evsir/contracts/intelligence";
import { config } from "../config.ts";
import { sql } from "../db.ts";
import { enqueue, ensureQueue, QUEUES } from "../jobs/queue.ts";
import { TREND_REPORT_PERIODS, type TrendReportPeriod } from "../reports/trend.ts";
import { audit } from "./auth.ts";

const reasonSchema = z.string().trim().min(1).max(1000);
const contentSchema = z.object({
  summary: z.string().trim().min(1).max(1000),
  keyEvents: z.array(z.object({ itemId: z.string().max(80), title: z.string().trim().min(1).max(240), sourceName: z.string().max(200), timelineAt: z.string().max(80) })).max(6),
  keyCompanies: z.array(z.string().trim().min(1).max(100)).max(8),
  trendScore: z.number().min(0).max(100),
  futureOutlook: z.string().max(600),
}).strict();

function invalid(message: string) { return Object.assign(new Error(message), { statusCode: 400 }); }
function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw invalid(result.error.issues.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`).join("; "));
}

export async function listTrendReportsAdmin(input: { slug?: string; q?: string }) {
  const slug = input.slug?.trim().slice(0, 80) || null;
  const term = input.q?.trim() ? `%${input.q.trim().replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;
  const rows = await sql<Array<{
    id: number; topic_slug: string; topic_name: string; period: TrendReportPeriod; status: string; content: Record<string, unknown>;
    generated_at: Date; model: string | null; prompt_version: string | null; revision: number; origin: string; job_id: string | null; last_error: string | null; updated_at: Date;
  }>>`
    SELECT r.id, r.topic_slug, t.name AS topic_name, r.period, r.status, r.content, r.generated_at, r.model,
      r.prompt_version, r.revision, r.origin, r.job_id, r.last_error, r.updated_at
    FROM trend_reports r JOIN topics t ON t.slug = r.topic_slug
    WHERE (${slug}::text IS NULL OR r.topic_slug = ${slug})
      AND (${term}::text IS NULL OR t.name ILIKE ${term} OR r.topic_slug ILIKE ${term})
    ORDER BY r.updated_at DESC, r.id DESC LIMIT 100`;
  const topics = await sql<Array<{ slug: string; name: string }>>`
    SELECT slug, name FROM topics
    UNION ALL
    SELECT e.id AS slug, e.name FROM entities e
    WHERE e.active AND e.entity_type IN ('company', 'product', 'technology', 'event')
      AND NOT EXISTS (SELECT 1 FROM topics t WHERE t.entity_id = e.id)
    ORDER BY name`;
  return {
    modelCallsEnabled: config.modelCallsEnabled,
    topics,
    reports: rows.map((row) => ({
      id: row.id,
      topicSlug: row.topic_slug,
      topicName: row.topic_name,
      period: row.period,
      status: row.status,
      content: Object.keys(row.content ?? {}).length ? TrendReportContentSchema.parse(row.content) : null,
      generatedAt: row.generated_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      model: row.model,
      promptVersion: row.prompt_version,
      revision: row.revision,
      origin: row.origin,
      jobId: row.job_id,
      error: row.last_error,
    })),
  };
}

const GenerateInput = z.object({
  topicSlug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,79}$/),
  period: z.enum(TREND_REPORT_PERIODS),
  reason: reasonSchema,
}).strict();

export async function requestTrendReport(input: unknown, actor: string) {
  const value = parse(GenerateInput, input);
  if (!config.modelCallsEnabled) throw Object.assign(new Error("管理员未启用模型调用，不能生成趋势报告。"), { code: "conflict" });
  await ensureQueue(QUEUES.trendReport);
  const queued = await sql.begin(async (tx) => {
    const [topic] = await tx<Array<{ name: string }>>`
      SELECT name FROM topics WHERE slug = ${value.topicSlug}
      UNION ALL SELECT name FROM entities WHERE id = ${value.topicSlug} AND active AND entity_type IN ('company', 'product', 'technology', 'event')
      LIMIT 1`;
    if (!topic) throw invalid("趋势主题不存在。");
    const [before] = await tx<Array<{ id: number; status: string; job_id: string | null }>>`
      SELECT id, status, job_id FROM trend_reports WHERE topic_slug = ${value.topicSlug} AND period = ${value.period} FOR UPDATE`;
    if (before && (before.status === "queued" || before.status === "running")) return { reportId: before.id, status: before.status, jobId: before.job_id, existing: true };
    const [row] = before
      ? await tx<Array<{ id: number }>>`UPDATE trend_reports SET status = 'queued', job_id = NULL, last_error = NULL, updated_at = now()
          WHERE id = ${before.id} RETURNING id`
      : await tx<Array<{ id: number }>>`INSERT INTO trend_reports (topic_slug, period, status, content, revision, origin)
          VALUES (${value.topicSlug}, ${value.period}, 'queued', '{}'::jsonb, 1, 'model') RETURNING id`;
    const jobId = await enqueue(QUEUES.trendReport, { reportId: row!.id, topicSlug: value.topicSlug, period: value.period }, {
      singletonKey: `trend-report:${value.topicSlug}:${value.period}`,
    }, tx);
    await tx`UPDATE trend_reports SET job_id = ${jobId}, updated_at = now() WHERE id = ${row!.id}`;
    return { reportId: row!.id, status: "queued", jobId, existing: false };
  });
  if (!queued.existing) await audit(actor, "trend-report.generate", `trend-report:${queued.reportId}`, value.reason, null, { topicSlug: value.topicSlug, period: value.period, jobId: queued.jobId });
  return queued;
}

export async function updateTrendReport(id: number, input: unknown, actor: string) {
  const value = parse(z.object({ content: contentSchema, reason: reasonSchema }).strict(), input);
  const result = await sql.begin(async (tx) => {
    const [before] = await tx<Array<{ topic_slug: string; period: string; content: Record<string, unknown>; generated_at: Date; revision: number; status: string; origin: string }>>`
      SELECT topic_slug, period, content, generated_at, revision, status, origin FROM trend_reports WHERE id = ${id} FOR UPDATE`;
    if (!before) return null;
    if (before.status === "queued" || before.status === "running") throw Object.assign(new Error("报告正在生成，完成后再编辑。"), { statusCode: 409 });
    if (Object.keys(before.content ?? {}).length === 0) throw Object.assign(new Error("这份报告尚无可编辑内容。"), { statusCode: 409 });
    const revision = before.revision + 1;
    if (Object.keys(before.content ?? {}).length) {
      await tx`INSERT INTO trend_report_revisions (report_id, revision, content, generated_at, reason, actor)
        VALUES (${id}, ${before.revision}, ${tx.json(before.content as never)}, ${before.generated_at}, ${value.reason}, ${actor})`;
    }
    await tx`UPDATE trend_reports SET content = ${tx.json(value.content as never)}, status = 'ready', revision = ${revision}, origin = 'manual', last_error = NULL, updated_at = now()
      WHERE id = ${id}`;
    return { id, revision, topicSlug: before.topic_slug, period: before.period, previousRevision: before.revision, previousOrigin: before.origin };
  });
  if (!result) return null;
  await audit(actor, "trend-report.update", `trend-report:${id}`, value.reason,
    { topicSlug: result.topicSlug, period: result.period, revision: result.previousRevision, origin: result.previousOrigin },
    { topicSlug: result.topicSlug, period: result.period, revision: result.revision, origin: "manual" });
  return { id, revision: result.revision };
}

export async function deleteTrendReport(id: number, reason: string, actor: string) {
  const note = parse(reasonSchema, reason);
  const before = await sql.begin(async (tx) => {
    const [before] = await tx<Array<{ topic_slug: string; period: string; revision: number; content: Record<string, unknown>; status: string }>>`
      SELECT topic_slug, period, revision, content, status FROM trend_reports WHERE id = ${id} FOR UPDATE`;
    if (!before) return null;
    if (before.status === "queued" || before.status === "running") throw Object.assign(new Error("报告正在生成，完成后再删除。"), { statusCode: 409 });
    await tx`DELETE FROM trend_reports WHERE id = ${id}`;
    return { topicSlug: before.topic_slug, period: before.period, revision: before.revision, status: before.status };
  });
  if (!before) return null;
  await audit(actor, "trend-report.delete", `trend-report:${id}`, note, before, null);
  return { id, deleted: true as const };
}
