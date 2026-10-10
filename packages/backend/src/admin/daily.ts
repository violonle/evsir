import { z } from "zod";
import { CATEGORIES } from "@evsir/industry/taxonomy";
import { beijingDate } from "@evsir/contracts/time";
import { config } from "../config.ts";
import { sql } from "../db.ts";
import { composeDaily } from "../reports/compose.ts";
import { selectedCondition } from "../publication/items.ts";
import { audit } from "./auth.ts";

const reasonSchema = z.string().trim().min(1).max(1000);
const pageOf = (value?: number) => Math.max(1, Math.floor(value ?? 1));
const badRequest = (message: string) => Object.assign(new Error(message), { statusCode: 400 });

function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const detail = result.error.issues.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`).join("; ");
  throw badRequest(detail);
}

function validDailyKey(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

export async function listDailyReports(input: { page?: number }) {
  const page = pageOf(input.page);
  const limit = 50;
  const [rows, count] = await Promise.all([
    sql<Array<{ id: number; key: string; content: Record<string, any>; generated_at: Date; model: string | null; revision: number; origin: string; updated_at: Date }>>`
      SELECT id, key, content, generated_at, model, revision, origin, updated_at
      FROM reports WHERE kind = 'daily' ORDER BY key DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    sql<Array<{ total: number }>>`SELECT count(*)::int AS total FROM reports WHERE kind = 'daily'`,
  ]);
  return {
    page,
    limit,
    total: count[0]?.total ?? 0,
    modelCallsEnabled: config.modelCallsEnabled,
    reports: rows.map((row) => ({
      id: row.id,
      key: row.key,
      title: typeof row.content?.lead?.title === "string" ? row.content.lead.title : `日报 · ${row.key}`,
      itemCount: (row.content?.sections ?? []).reduce((sum: number, section: any) => sum + (Array.isArray(section.items) ? section.items.length : 0), 0),
      generatedAt: row.generated_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      model: row.model,
      revision: row.revision,
      origin: row.origin,
    })),
  };
}

export async function dailyReportDetail(key: string) {
  if (!validDailyKey(key)) throw badRequest("日报日期格式无效。");
  const [row] = await sql<Array<{ id: number; key: string; window_start: Date; window_end: Date; content: Record<string, any>; generated_at: Date; model: string | null; revision: number; origin: string; updated_at: Date }>>`
    SELECT id, key, window_start, window_end, content, generated_at, model, revision, origin, updated_at
    FROM reports WHERE kind = 'daily' AND key = ${key}`;
  if (!row) return null;
  return {
    id: row.id,
    key: row.key,
    windowStart: row.window_start.toISOString(),
    windowEnd: row.window_end.toISOString(),
    content: row.content,
    generatedAt: row.generated_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    model: row.model,
    revision: row.revision,
    origin: row.origin,
  };
}

export async function searchDailyArticles(input: { q?: string; category?: string; page?: number }) {
  const page = pageOf(input.page);
  const limit = 40;
  const term = input.q?.trim() ? `%${input.q.trim().replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;
  const category = CATEGORIES.find((item) => item.key === input.category)?.key ?? null;
  const now = new Date();
  const where = sql`
    ${selectedCondition(now)}
      AND (${term}::text IS NULL OR p.title ILIKE ${term} OR coalesce(p.summary, '') ILIKE ${term} OR s.name ILIKE ${term})
      AND (${category}::text IS NULL OR p.category = ${category})`;
  const [rows, count] = await Promise.all([
    sql<Array<{
      id: string; fact_id: number | null; fact_public_id: string | null; story_public_id: string | null;
      title: string; summary: string | null; category: string | null; score: number | null; first_party: boolean;
      source_id: string; source_name: string; source_url: string; source_icon: string | null; at: Date;
    }>>`
      SELECT p.article_id AS id, p.fact_id, f.public_id AS fact_public_id, st.public_id::text AS story_public_id,
        p.title, p.summary, p.category, p.score, p.first_party, s.id AS source_id, s.name AS source_name,
        p.url AS source_url, s.icon_url AS source_icon, coalesce(p.published_at, p.discovered_at) AS at
      FROM publications p JOIN sources s ON s.id = p.source_id
      LEFT JOIN facts f ON f.id = p.fact_id LEFT JOIN stories st ON st.id = f.story_id AND st.merged_into IS NULL
      WHERE ${where}
      ORDER BY p.timeline_at DESC, p.article_id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    sql<Array<{ total: number }>>`
      SELECT count(*)::int AS total FROM publications p JOIN sources s ON s.id = p.source_id WHERE ${where}`,
  ]);
  return {
    page,
    limit,
    total: count[0]?.total ?? 0,
    articles: rows.map((row) => ({
      itemId: row.id,
      factId: row.fact_public_id,
      storyPublicId: row.story_public_id,
      title: row.title,
      summary: row.summary ?? "",
      sourceName: row.source_name,
      sourceUrl: row.source_url,
      sourceId: row.source_id,
      sourceIcon: row.source_icon,
      firstParty: row.first_party,
      role: row.first_party ? "官方" : "媒体",
      score: row.score === null ? null : Number(row.score),
      publishedAt: row.at.toISOString(),
      category: row.category,
      section: CATEGORIES.find((item) => item.key === row.category)?.section ?? "产业与市场",
    })),
  };
}

const DailyEntry = z.object({
  itemId: z.string().trim().min(1).max(80),
  factId: z.string().nullable().optional(),
  storyPublicId: z.string().nullable().optional(),
  title: z.string().trim().min(1).max(240),
  summary: z.string().max(4000),
  sourceName: z.string().max(200),
  sourceUrl: z.string().max(2000),
  sourceId: z.string().max(200),
  sourceIcon: z.string().max(2000).nullable().optional(),
  firstParty: z.boolean(),
  role: z.string().max(80),
  score: z.number().nullable(),
  publishedAt: z.string().max(80),
}).passthrough();

const DailyContent = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lead: z.object({ title: z.string().max(120), leadParagraph: z.string().max(600) }).nullable().optional(),
  highlights: z.array(z.string().max(80)).max(12).optional(),
  sections: z.array(z.object({ label: z.string().trim().min(1).max(100), items: z.array(DailyEntry).max(50) }).passthrough()).max(12),
  flashes: z.array(DailyEntry).max(30).optional(),
  metrics: z.record(z.string(), z.unknown()).optional(),
  windowStart: z.string().max(80).optional(),
  windowEnd: z.string().max(80).optional(),
  generator: z.record(z.string(), z.unknown()).optional(),
}).passthrough();

const DailyEdit = z.object({ content: DailyContent, reason: reasonSchema }).strict();

export async function updateDailyReport(key: string, input: unknown, actor: string) {
  if (!validDailyKey(key)) throw badRequest("日报日期格式无效。");
  const value = parseInput(DailyEdit, input);
  if (value.content.date !== key) throw badRequest("日报内容日期与目标日报不一致。");
  return sql.begin(async (tx) => {
    const [before] = await tx<Array<{ id: number; revision: number; content: Record<string, any>; generated_at: Date; origin: string }>>`
      SELECT id, revision, content, generated_at, origin FROM reports WHERE kind = 'daily' AND key = ${key} FOR UPDATE`;
    if (!before) return null;
    const revision = before.revision + 1;
    await tx`INSERT INTO report_revisions (report_id, revision, content, generated_at, reason)
      VALUES (${before.id}, ${before.revision}, ${tx.json(before.content as never)}, ${before.generated_at}, ${value.reason}) ON CONFLICT DO NOTHING`;
    await tx`UPDATE reports SET content = ${tx.json(value.content as never)}, revision = ${revision}, origin = 'manual', updated_at = now()
      WHERE id = ${before.id}`;
    await audit(actor, "daily.update", `daily:${key}`, value.reason,
      { revision: before.revision, origin: before.origin }, { revision, origin: "manual" });
    return { key, revision };
  });
}

export async function deleteDailyReport(key: string, reason: string, actor: string) {
  if (!validDailyKey(key)) throw badRequest("日报日期格式无效。");
  const note = parseInput(reasonSchema, reason);
  return sql.begin(async (tx) => {
    const [before] = await tx<Array<{ id: number; revision: number; generated_at: Date; content: Record<string, any>; origin: string }>>`
      SELECT id, revision, generated_at, content, origin FROM reports WHERE kind = 'daily' AND key = ${key} FOR UPDATE`;
    if (!before) return null;
    await tx`DELETE FROM reports WHERE id = ${before.id}`;
    await audit(actor, "daily.delete", `daily:${key}`, note,
      { id: before.id, revision: before.revision, generatedAt: before.generated_at, origin: before.origin, title: before.content?.lead?.title ?? null }, null);
    return { key, deleted: true as const };
  });
}

const GenerateDailyInput = z.object({ reason: reasonSchema }).strict();

export async function generateDailyReport(input: unknown, actor: string) {
  const value = parseInput(GenerateDailyInput, input);
  if (!config.modelCallsEnabled) throw Object.assign(new Error("管理员未启用模型调用，不能生成日报。"), { code: "conflict" });
  const date = beijingDate(new Date());
  const result = await composeDaily(date, `admin:${actor}: ${value.reason}`);
  await audit(actor, "daily.generate", `daily:${date}`, value.reason, null, result);
  return result;
}
