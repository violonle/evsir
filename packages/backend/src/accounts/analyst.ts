import { sql } from "../db.ts";
import { selectedCondition } from "../publication/items.ts";
import { listTrends, type TopicTrend } from "../intelligence/trends.ts";

export interface AnalystContext {
  query: string;
  signals: Array<{
    id: string;
    slug: string;
    title: string;
    summary: string | null;
    overallScore: number;
    source: string;
  }>;
  trends: Array<{
    id: string;
    slug: string;
    name: string;
    recentCount: number;
    previousCount: number;
    direction: TopicTrend["direction"];
    trendScore: number | null;
  }>;
  reports: Array<{
    id: string;
    trendName: string;
    trendSlug: string;
    summary: string;
    futureOutlook: string;
    period: string;
  }>;
}

export interface AnalystCitations {
  signals: Array<{ id: string; slug: string; title: string; source: string; score: number }>;
  trends: Array<{
    id: string;
    slug: string;
    name: string;
    recentCount: number;
    previousCount: number;
    direction: TopicTrend["direction"];
    trendScore: number | null;
  }>;
  reports: Array<{ id: string; trend: string; period: string }>;
}

export interface AnalystTrendReportCard {
  id: number;
  trendSlug: string;
  trendName: string;
  period: string;
  summary: string;
  futureOutlook: string;
  trendScore: number;
  generatedAt: string;
}

export const ANALYST_PROMPT = `You are EVSir AI Analyst. Analyze the provided signals, trends, and reports to answer the user's question.

Rules:
- Be concise and factual
- Reference specific signals by title
- Identify key trends and their momentum
- Provide actionable insights
- Structure your response with clear sections
- If data is insufficient, say so honestly

Output format (plain text, no markdown):
SUMMARY: 2-3 sentence overview
KEY FINDINGS: bullet list of 3-5 findings
TREND ANALYSIS: what trends are relevant and why
OUTLOOK: 1-2 sentences on what to watch
RECOMMENDED ACTIONS: 2-3 specific next steps`;

/** Keep EVSir's query-term behavior so signal, trend, and report matching stays consistent. */
export function extractAnalystTerms(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter((term) => term.length > 2).slice(0, 6);
}

function likeValue(value: string) {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function includesTerm(value: string, terms: string[]) {
  const normalized = value.toLowerCase();
  return !terms.length || terms.some((term) => normalized.includes(term));
}

/** Rebuild EVSir's query context from its currently released publication and intelligence data. */
export async function gatherAnalystContext(query: string, now = new Date()): Promise<AnalystContext> {
  const terms = extractAnalystTerms(query);
  const signalSearch = terms.length
    ? terms.reduce((filter, term) => {
        const like = likeValue(term);
        return sql`${filter} OR p.title ILIKE ${like} OR coalesce(p.summary, '') ILIKE ${like}`;
      }, sql`FALSE`)
    : sql`TRUE`;
  const reportSearch = terms.length
    ? terms.reduce((filter, term) => sql`${filter} OR coalesce(r.content->>'summary', '') ILIKE ${likeValue(term)}`, sql`FALSE`)
    : sql`TRUE`;

  const [signals, allTrends, reportRows] = await Promise.all([
    sql<Array<{ id: string; title: string; summary: string | null; score: number | null; source: string }>>`
      SELECT p.article_id AS id, p.title, p.summary, p.score, s.name AS source
      FROM publications p JOIN sources s ON s.id = p.source_id
      WHERE ${selectedCondition(now)} AND p.eligible AND ${signalSearch}
      ORDER BY p.score DESC NULLS LAST, p.timeline_at DESC, p.article_id DESC
      LIMIT 8`,
    listTrends(now),
    sql<Array<{
      id: number; trend_slug: string; trend_name: string; period: string; summary: string;
      future_outlook: string; trend_score: number | null;
    }>>`
      SELECT r.id, r.topic_slug AS trend_slug, coalesce(t.name, e.name, r.topic_slug) AS trend_name,
        r.period, r.content->>'summary' AS summary, coalesce(r.content->>'futureOutlook', '') AS future_outlook,
        nullif(r.content->>'trendScore', '')::numeric AS trend_score
      FROM trend_reports r
      LEFT JOIN topics t ON t.slug = r.topic_slug
      LEFT JOIN entities e ON e.id = r.topic_slug AND e.active
      WHERE r.status = 'ready' AND coalesce(r.content->>'summary', '') <> '' AND ${reportSearch}
      ORDER BY r.generated_at DESC, r.id DESC
      LIMIT 3`,
  ]);

  const reports = reportRows.map((report) => ({
    id: String(report.id),
    trendName: report.trend_name,
    trendSlug: report.trend_slug,
    summary: report.summary,
    futureOutlook: report.future_outlook,
    period: report.period,
  }));
  const reportScores = new Map(reportRows.map((report) => [report.trend_slug, report.trend_score === null ? null : Number(report.trend_score)]));
  const trends = allTrends
    .filter((trend) => includesTerm(trend.name, terms))
    .slice(0, 5)
    .map((trend) => ({
      id: trend.slug,
      slug: trend.slug,
      name: trend.name,
      recentCount: trend.recentCount,
      previousCount: trend.previousCount,
      direction: trend.direction,
      trendScore: reportScores.get(trend.slug) ?? null,
    }));

  return {
    query,
    signals: signals.map((signal) => ({
      id: signal.id,
      slug: signal.id,
      title: signal.title,
      summary: signal.summary,
      overallScore: signal.score === null ? 0 : Number(signal.score),
      source: signal.source,
    })),
    trends,
    reports,
  };
}

export function buildAnalystPrompt(context: AnalystContext): string {
  const signalSection = context.signals.length
    ? context.signals.map((signal, index) =>
      `${index + 1}. "${signal.title}" (${signal.source}, score: ${Math.round(signal.overallScore)})\n   ${signal.summary ?? ""}`,
    ).join("\n\n")
    : "No matching signals found.";
  const trendSection = context.trends.length
    ? context.trends.map((trend) => {
      const score = trend.trendScore === null ? "no report score" : `report trend score ${Math.round(trend.trendScore)}`;
      return `- ${trend.name}: ${trend.recentCount} signals in the last 7 days vs ${trend.previousCount} in the previous 7 days (${trend.direction}; ${score})`;
    }).join("\n")
    : "No matching trends found.";
  const reportSection = context.reports.length
    ? context.reports.map((report) => `- ${report.trendName} (${report.period}): ${report.summary}${report.futureOutlook ? ` Outlook: ${report.futureOutlook}` : ""}`).join("\n")
    : "No matching reports found.";

  return `User question: ${context.query}

RELEVANT SIGNALS:
${signalSection}

RELEVANT TRENDS:
${trendSection}

RELEVANT REPORTS:
${reportSection}

Based on the above data, provide your analysis.`;
}

export function buildFallbackAnswer(context: AnalystContext): string {
  const currentRead = context.signals.length
    ? `Current read: ${context.signals.slice(0, 3).map((signal) => signal.title).join(" / ")}.`
    : "Current read: no direct signal match was found.";
  const trendPressure = context.trends.length
    ? `Trend pressure: ${context.trends.map((trend) => `${trend.name} (${trend.recentCount} vs ${trend.previousCount}, ${trend.direction})`).join(", ")}.`
    : "Trend pressure: no matching active trend is currently indexed.";
  return [`Question: ${context.query}`, "", currentRead, trendPressure, "", "AI analysis unavailable. Review the cited signals manually."].join("\n");
}

export function citationsOf(context: AnalystContext): AnalystCitations {
  return {
    signals: context.signals.map((signal) => ({
      id: signal.id,
      slug: signal.slug,
      title: signal.title,
      source: signal.source,
      score: signal.overallScore,
    })),
    trends: context.trends,
    reports: context.reports.map((report) => ({ id: report.id, trend: report.trendName, period: report.period })),
  };
}

export async function listLatestAnalystTrendReports(limit = 12): Promise<AnalystTrendReportCard[]> {
  const take = Math.max(1, Math.min(Math.trunc(limit || 12), 24));
  const rows = await sql<Array<{
    id: number; trend_slug: string; trend_name: string; period: string; summary: string;
    future_outlook: string; trend_score: number; generated_at: Date;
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
