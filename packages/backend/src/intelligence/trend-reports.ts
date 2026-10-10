import type { TrendReportsView } from "@evsir/contracts/intelligence";
import { TrendReportContentSchema } from "@evsir/contracts/intelligence";
import { sql } from "../db.ts";

export interface AnalystTrendReportCard {
  id: number;
  trendSlug: string;
  trendName: string;
  period: TrendReportsView["reports"][number]["period"];
  summary: string;
  futureOutlook: string;
  trendScore: number;
  generatedAt: string;
}

/** Recent ready reports for the intelligence workbench; report generation remains a worker job. */
export async function listLatestAnalystTrendReports(limit = 12): Promise<AnalystTrendReportCard[]> {
  const take = Math.max(1, Math.min(Math.trunc(limit || 12), 24));
  const rows = await sql<Array<{
    id: number; trend_slug: string; trend_name: string; period: TrendReportsView["reports"][number]["period"];
    summary: string; future_outlook: string; trend_score: number; generated_at: Date;
  }>>`
    SELECT r.id, r.topic_slug AS trend_slug, coalesce(t.name, e.name, r.topic_slug) AS trend_name,
      r.period, r.content->>'summary' AS summary, coalesce(r.content->>'futureOutlook', '') AS future_outlook,
      coalesce(nullif(r.content->>'trendScore', '')::numeric, 0) AS trend_score, r.generated_at
    FROM trend_reports r
    LEFT JOIN topics t ON t.slug = r.topic_slug
    LEFT JOIN entities e ON e.id = r.topic_slug AND e.active
    WHERE r.status = 'ready' AND coalesce(r.content->>'summary', '') <> ''
    ORDER BY r.generated_at DESC, r.id DESC
    LIMIT ${take}`;
  return rows.map((row) => ({
    id: row.id,
    trendSlug: row.trend_slug,
    trendName: row.trend_name,
    period: row.period,
    summary: row.summary,
    futureOutlook: row.future_outlook,
    trendScore: Number(row.trend_score),
    generatedAt: row.generated_at.toISOString(),
  }));
}

export async function listPublicTrendReports(slug: string, premium: boolean): Promise<TrendReportsView> {
  const rows = await sql<Array<{ period: TrendReportsView["reports"][number]["period"]; content: unknown; generated_at: Date; revision: number }>>`
    SELECT period, content, generated_at, revision FROM trend_reports
    WHERE topic_slug = ${slug} AND status = 'ready' ORDER BY
      CASE period WHEN 'seven_days' THEN 1 WHEN 'thirty_days' THEN 2 WHEN 'ninety_days' THEN 3 ELSE 4 END`;
  return {
    premium,
    reports: rows.map((row) => ({
      period: row.period,
      generatedAt: row.generated_at.toISOString(),
      revision: row.revision,
      content: premium ? TrendReportContentSchema.parse(row.content) : null,
    })),
  };
}
