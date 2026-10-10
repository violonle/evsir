import { sql } from "../db.ts";
import type { ReaderPlan } from "../accounts/membership.ts";

export type ReportType = "quarterly" | "annual";

export interface FinancialReport {
  id: number;
  entityId: string;
  period: string;
  periodStart: string | null;
  periodEnd: string | null;
  reportType: ReportType;
  currency: string;
  sourceUrl: string | null;
  filedAt: Date | null;
  summary: string | null;
  tierRequired: ReaderPlan;
}

export interface FinancialMetric {
  metricKey: string;
  metricValue: number | null;
  unit: string | null;
}

type ReportRow = {
  id: number;
  entity_id: string;
  period: string;
  period_start: string | null;
  period_end: string | null;
  report_type: ReportType;
  currency: string;
  source_url: string | null;
  filed_at: Date | null;
  summary: string | null;
  tier_required: ReaderPlan;
};

function reportFromRow(r: ReportRow): FinancialReport {
  return {
    id: r.id,
    entityId: r.entity_id,
    period: r.period,
    periodStart: r.period_start,
    periodEnd: r.period_end,
    reportType: r.report_type,
    currency: r.currency,
    sourceUrl: r.source_url,
    filedAt: r.filed_at,
    summary: r.summary,
    tierRequired: r.tier_required,
  };
}

/** 按 (entity_id, period) 幂等写入财报 */
export async function upsertReport(input: {
  entityId: string;
  period: string;
  reportType: ReportType;
  periodStart?: string | null;
  periodEnd?: string | null;
  currency?: string;
  sourceUrl?: string | null;
  filedAt?: Date | null;
  summary?: string | null;
  tierRequired?: ReaderPlan;
}): Promise<FinancialReport> {
  const [row] = await sql<ReportRow[]>`
    INSERT INTO financial_reports
      (entity_id, period, report_type, period_start, period_end, currency, source_url, filed_at, summary, tier_required)
    VALUES (${input.entityId}, ${input.period}, ${input.reportType},
            ${input.periodStart ?? null}, ${input.periodEnd ?? null}, ${input.currency ?? "CNY"},
            ${input.sourceUrl ?? null}, ${input.filedAt ?? null}, ${input.summary ?? null},
            ${input.tierRequired ?? "premium"})
    ON CONFLICT (entity_id, period) DO UPDATE SET
      report_type = EXCLUDED.report_type, period_start = EXCLUDED.period_start,
      period_end = EXCLUDED.period_end, currency = EXCLUDED.currency,
      source_url = EXCLUDED.source_url, filed_at = EXCLUDED.filed_at,
      summary = EXCLUDED.summary, tier_required = EXCLUDED.tier_required,
      updated_at = now()
    RETURNING *`;
  return reportFromRow(row);
}

/** 批量写入指标（行式存储） */
export async function setMetrics(reportId: number, metrics: (FinancialMetric & { displayOrder?: number })[]): Promise<void> {
  await sql`DELETE FROM financial_metrics WHERE report_id = ${reportId}`;
  for (const [i, m] of metrics.entries()) {
    await sql`
      INSERT INTO financial_metrics (report_id, metric_key, metric_value, unit, display_order)
      VALUES (${reportId}, ${m.metricKey}, ${m.metricValue}, ${m.unit ?? null}, ${m.displayOrder ?? i})`;
  }
}

export async function getReportWithMetrics(
  entityId: string,
  period: string
): Promise<{ report: FinancialReport; metrics: FinancialMetric[] } | null> {
  const [row] = await sql<ReportRow[]>`
    SELECT * FROM financial_reports WHERE entity_id = ${entityId} AND period = ${period}`;
  if (!row) return null;
  const metrics = await sql<{ metric_key: string; metric_value: number | null; unit: string | null }[]>`
    SELECT metric_key, metric_value, unit FROM financial_metrics
    WHERE report_id = ${row.id} ORDER BY display_order`;
  return {
    report: reportFromRow(row),
    metrics: metrics.map((m) => ({ metricKey: m.metric_key, metricValue: m.metric_value, unit: m.unit })),
  };
}

export async function listReports(entityId: string, limit = 8): Promise<FinancialReport[]> {
  const rows = await sql<ReportRow[]>`
    SELECT * FROM financial_reports
    WHERE entity_id = ${entityId} ORDER BY period DESC LIMIT ${limit}`;
  return rows.map(reportFromRow);
}

/** 同业对比：多家公司同一期间的核心指标（规划中的对比功能） */
export async function comparePeriod(
  entityIds: string[],
  period: string,
  metricKeys: string[]
): Promise<{ entityId: string; metrics: Record<string, { value: number | null; unit: string | null }> }[]> {
  if (entityIds.length === 0 || metricKeys.length === 0) return [];
  const rows = await sql<{ entity_id: string; metric_key: string; metric_value: number | null; unit: string | null }[]>`
    SELECT r.entity_id, m.metric_key, m.metric_value, m.unit
    FROM financial_reports r JOIN financial_metrics m ON m.report_id = r.id
    WHERE r.entity_id = ANY(${entityIds}) AND r.period = ${period} AND m.metric_key = ANY(${metricKeys})`;
  const byEntity = new Map<string, Record<string, { value: number | null; unit: string | null }>>();
  for (const r of rows) {
    if (!byEntity.has(r.entity_id)) byEntity.set(r.entity_id, {});
    byEntity.get(r.entity_id)![r.metric_key] = { value: r.metric_value, unit: r.unit };
  }
  return entityIds.map((entityId) => ({ entityId, metrics: byEntity.get(entityId) ?? {} }));
}
