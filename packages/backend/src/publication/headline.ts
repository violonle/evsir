import { addDays, beijingDate, beijingMidnight } from "@evsir/contracts/time";
import type { HomeHeadline } from "@evsir/contracts/site";
import { sql, type Db } from "../db.ts";
import { ITEM_COLUMNS, ITEM_FROM, selectedCondition, toFeedItemSummary, type ItemRow } from "./items.ts";

const HEADLINE_CANDIDATE_LIMIT = 20;

export interface HeadlineCandidateRef {
  articleId: string;
  rank: number;
  headlineAt: string | null;
  isHeadline: boolean;
}

export function headlineDayBounds(now: Date) {
  const today = beijingDate(now);
  return { start: beijingMidnight(today), end: beijingMidnight(addDays(today, 1)) };
}

/** The day's highest-scoring visible selected publications, matching EVSir's top-20 rule. */
export async function listHeadlineCandidates(db: Db = sql, now = new Date()): Promise<HeadlineCandidateRef[]> {
  const { start, end } = headlineDayBounds(now);
  const rows = await db<Array<{ article_id: string; headline_at: Date | null }>>`
    SELECT p.article_id, p.headline_at
    FROM publications p
    JOIN sources s ON s.id = p.source_id
    LEFT JOIN analyses an ON an.id = p.analysis_id
    WHERE ${selectedCondition(now)} AND p.eligible
      AND s.participation_mode = 'editorial' AND s.tier <> 'EXCLUDE_MP'
      AND coalesce(an.created_at, p.discovered_at) >= ${start}
      AND coalesce(an.created_at, p.discovered_at) < ${end}
    ORDER BY p.score DESC NULLS LAST, p.timeline_at DESC, p.article_id
    LIMIT ${HEADLINE_CANDIDATE_LIMIT}`;
  return rows.map((row, index) => ({
    articleId: row.article_id,
    rank: index + 1,
    headlineAt: row.headline_at?.toISOString() ?? null,
    isHeadline: Boolean(row.headline_at && row.headline_at >= start && row.headline_at < end),
  }));
}

interface HeadlineItemRow extends ItemRow {
  analysis_output: unknown;
}

function trendScore(output: unknown, fallback: number | null): number | null {
  if (output && typeof output === "object" && !Array.isArray(output)) {
    const dimensions = (output as Record<string, unknown>).scoreDimensions;
    if (dimensions && typeof dimensions === "object" && !Array.isArray(dimensions)) {
      const trend = (dimensions as Record<string, unknown>).trend;
      if (typeof trend === "number" && Number.isFinite(trend)) return trend;
    }
  }
  return fallback === null ? null : Number(fallback);
}

/** Current Beijing-day headline. It still passes the shared public selection and release gates. */
export async function loadHomepageHeadline(now = new Date()): Promise<HomeHeadline | null> {
  const { start, end } = headlineDayBounds(now);
  const [row] = await sql<HeadlineItemRow[]>`
    SELECT ${ITEM_COLUMNS}, p.headline_at,
      (SELECT an.output FROM analyses an WHERE an.id = p.analysis_id) AS analysis_output
    ${ITEM_FROM}
    WHERE ${selectedCondition(now)} AND p.eligible
      AND p.headline_at >= ${start} AND p.headline_at < ${end}
    ORDER BY p.headline_at DESC, p.score DESC NULLS LAST, p.article_id
    LIMIT 1`;
  if (!row) return null;
  return {
    ...toFeedItemSummary(row),
    whyItMatters: Array.isArray(row.why_it_matters)
      ? row.why_it_matters.filter((point): point is string => typeof point === "string")
      : [],
    trendScore: trendScore(row.analysis_output, row.score === null ? null : Number(row.score)),
  };
}
