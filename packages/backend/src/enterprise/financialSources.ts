import { sql } from "../db.ts";
import type { ReaderPlan } from "../accounts/membership.ts";

export type FinancialArticleKind = "brand_weekly" | "institution";

export interface FinancialArticle {
  id: number;
  entityId: string;
  kind: FinancialArticleKind;
  title: string;
  url: string | null;
  summary: string | null;
  sourceName: string | null;
  publishedAt: Date | null;
  tierRequired: ReaderPlan;
}

type ArticleRow = {
  id: number;
  entity_id: string;
  kind: FinancialArticleKind;
  title: string;
  url: string | null;
  summary: string | null;
  source_name: string | null;
  published_at: Date | null;
  tier_required: ReaderPlan;
};

function articleFromRow(r: ArticleRow): FinancialArticle {
  return {
    id: r.id,
    entityId: r.entity_id,
    kind: r.kind,
    title: r.title,
    url: r.url,
    summary: r.summary,
    sourceName: r.source_name,
    publishedAt: r.published_at,
    tierRequired: r.tier_required,
  };
}

/** 写入抓取到的品牌周报 / 机构解读（按 url 幂等） */
export async function upsertFinancialArticle(input: {
  entityId: string;
  kind: FinancialArticleKind;
  title: string;
  url?: string | null;
  summary?: string | null;
  sourceName?: string | null;
  publishedAt?: Date | null;
  tierRequired?: ReaderPlan;
}): Promise<number> {
  if (input.url) {
    const [existing] = await sql<{ id: number }[]>`
      SELECT id FROM financial_articles WHERE url = ${input.url} LIMIT 1`;
    if (existing) return existing.id;
  }
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO financial_articles
      (entity_id, kind, title, url, summary, source_name, published_at, tier_required)
    VALUES (${input.entityId}, ${input.kind}, ${input.title}, ${input.url ?? null},
            ${input.summary ?? null}, ${input.sourceName ?? null}, ${input.publishedAt ?? null},
            ${input.tierRequired ?? "premium"})
    RETURNING id`;
  return row.id;
}

export async function listFinancialArticles(
  entityId: string,
  kind: FinancialArticleKind,
  limit = 20
): Promise<FinancialArticle[]> {
  const rows = await sql<ArticleRow[]>`
    SELECT * FROM financial_articles
    WHERE entity_id = ${entityId} AND kind = ${kind}
    ORDER BY published_at DESC NULLS LAST LIMIT ${limit}`;
  return rows.map(articleFromRow);
}

export interface FinancialAnalysis {
  id: number;
  entityId: string;
  period: string;
  title: string;
  body: string | null;
  chartSpecs: unknown[];
  tierRequired: ReaderPlan;
}

/** 写入 AI 自有解读（按公司+期间幂等） */
export async function upsertFinancialAnalysis(input: {
  entityId: string;
  period: string;
  title: string;
  body?: string | null;
  chartSpecs?: unknown[];
  tierRequired?: ReaderPlan;
}): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO financial_analyses (entity_id, period, title, body, chart_specs, tier_required)
    VALUES (${input.entityId}, ${input.period}, ${input.title}, ${input.body ?? null},
            ${JSON.stringify(input.chartSpecs ?? [])}::jsonb, ${input.tierRequired ?? "premium"})
    ON CONFLICT (entity_id, period) DO UPDATE SET
      title = EXCLUDED.title, body = EXCLUDED.body, chart_specs = EXCLUDED.chart_specs,
      tier_required = EXCLUDED.tier_required, updated_at = now()
    RETURNING id`;
  return row.id;
}

export async function getFinancialAnalysis(
  entityId: string,
  period: string
): Promise<FinancialAnalysis | null> {
  const [row] = await sql<{
    id: number; entity_id: string; period: string; title: string;
    body: string | null; chart_specs: unknown[]; tier_required: ReaderPlan;
  }[]>`
    SELECT * FROM financial_analyses WHERE entity_id = ${entityId} AND period = ${period}`;
  if (!row) return null;
  return {
    id: row.id,
    entityId: row.entity_id,
    period: row.period,
    title: row.title,
    body: row.body,
    chartSpecs: row.chart_specs,
    tierRequired: row.tier_required,
  };
}
