import { sql } from "../db.ts";
import type { ReaderPlan } from "../accounts/membership.ts";

export type WeeklySource = "manual" | "auto";

export interface WeeklyReport {
  id: number;
  title: string;
  summary: string | null;
  body: string | null;
  coverUrl: string | null;
  entityIds: string[];
  source: WeeklySource;
  periodLabel: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  tierRequired: ReaderPlan;
  publishedAt: Date | null;
}

type Row = {
  id: number;
  title: string;
  summary: string | null;
  body: string | null;
  cover_url: string | null;
  entity_ids: string[];
  source: WeeklySource;
  period_label: string | null;
  period_start: string | null;
  period_end: string | null;
  tier_required: ReaderPlan;
  published_at: Date | null;
};

function fromRow(r: Row): WeeklyReport {
  return {
    id: r.id,
    title: r.title,
    summary: r.summary,
    body: r.body,
    coverUrl: r.cover_url,
    entityIds: r.entity_ids,
    source: r.source,
    periodLabel: r.period_label,
    periodStart: r.period_start,
    periodEnd: r.period_end,
    tierRequired: r.tier_required,
    publishedAt: r.published_at,
  };
}

export async function createWeeklyReport(input: {
  title: string;
  summary?: string | null;
  body?: string | null;
  coverUrl?: string | null;
  entityIds?: string[];
  source?: WeeklySource;
  periodLabel?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  tierRequired?: ReaderPlan;
  createdBy?: string | null;
}): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO weekly_reports
      (title, summary, body, cover_url, entity_ids, source, period_label, period_start, period_end,
       tier_required, created_by)
    VALUES (${input.title}, ${input.summary ?? null}, ${input.body ?? null}, ${input.coverUrl ?? null},
            ${input.entityIds ?? []}::text[], ${input.source ?? "manual"},
            ${input.periodLabel ?? null}, ${input.periodStart ?? null}, ${input.periodEnd ?? null},
            ${input.tierRequired ?? "premium"}, ${input.createdBy ?? null})
    RETURNING id`;
  return row.id;
}

/** 发布（运营后台）：可更新关联实体 */
export async function publishWeeklyReport(id: number, entityIds?: string[]): Promise<void> {
  if (entityIds !== undefined) {
    await sql`UPDATE weekly_reports
              SET entity_ids = ${entityIds}::text[], status = 'published',
                  published_at = now(), updated_at = now()
              WHERE id = ${id}`;
  } else {
    await sql`UPDATE weekly_reports
              SET status = 'published', published_at = now(), updated_at = now()
              WHERE id = ${id}`;
  }
}

export async function updateWeeklyReport(
  id: number,
  patch: Partial<{ title: string; summary: string | null; body: string | null; coverUrl: string | null; entityIds: string[]; tierRequired: ReaderPlan }>
): Promise<void> {
  if (patch.title !== undefined)
    await sql`UPDATE weekly_reports SET title = ${patch.title}, updated_at = now() WHERE id = ${id}`;
  if (patch.summary !== undefined)
    await sql`UPDATE weekly_reports SET summary = ${patch.summary}, updated_at = now() WHERE id = ${id}`;
  if (patch.body !== undefined)
    await sql`UPDATE weekly_reports SET body = ${patch.body}, updated_at = now() WHERE id = ${id}`;
  if (patch.coverUrl !== undefined)
    await sql`UPDATE weekly_reports SET cover_url = ${patch.coverUrl}, updated_at = now() WHERE id = ${id}`;
  if (patch.entityIds !== undefined)
    await sql`UPDATE weekly_reports SET entity_ids = ${patch.entityIds}::text[], updated_at = now() WHERE id = ${id}`;
  if (patch.tierRequired !== undefined)
    await sql`UPDATE weekly_reports SET tier_required = ${patch.tierRequired}, updated_at = now() WHERE id = ${id}`;
}

/** 按用户等级过滤已发布周报 */
export async function listPublishedWeekly(opts: { plan: ReaderPlan; limit?: number }): Promise<WeeklyReport[]> {
  const rank: Record<ReaderPlan, number> = { free: 0, premium: 1, diamond: 2 };
  const allowed = (Object.keys(rank) as ReaderPlan[]).filter((p) => rank[p] <= rank[opts.plan]);
  const rows = await sql<Row[]>`
    SELECT * FROM weekly_reports
    WHERE status = 'published' AND tier_required = ANY(${allowed})
    ORDER BY published_at DESC LIMIT ${opts.limit ?? 20}`;
  return rows.map(fromRow);
}

export async function getWeeklyReport(id: number): Promise<WeeklyReport | null> {
  const [row] = await sql<Row[]>`SELECT * FROM weekly_reports WHERE id = ${id}`;
  return row ? fromRow(row) : null;
}

/** 运营后台：草稿 + 已发布列表 */
export async function listAllWeeklyForAdmin(limit = 50): Promise<(WeeklyReport & { status: string; source: WeeklySource })[]> {
  const rows = await sql<(Row & { status: string })[]>`
    SELECT * FROM weekly_reports ORDER BY updated_at DESC LIMIT ${limit}`;
  return rows.map((r) => ({ ...fromRow(r), status: r.status, source: r.source }));
}
