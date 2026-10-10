// EVSir-style signal momentum ranking, derived only from the currently released publication set.
import type { MomentumSignal } from "@evsir/contracts/intelligence";
import { sql } from "../db.ts";
import { ITEM_COLUMNS, ITEM_FROM, selectedCondition, toFeedItemSummary, type ItemRow } from "./items.ts";

interface CandidateRow extends ItemRow {
  analysis_output: Record<string, unknown> | null;
  topic_count: number;
}

function axisScores(output: unknown, fallback: number | null) {
  if (!output || typeof output !== "object" || Array.isArray(output)) return { trend: fallback ?? 0, importance: fallback ?? 0 };
  const dimensions = (output as Record<string, unknown>).scoreDimensions;
  if (!dimensions || typeof dimensions !== "object" || Array.isArray(dimensions)) return { trend: fallback ?? 0, importance: fallback ?? 0 };
  const values = dimensions as Record<string, unknown>;
  const trend = typeof values.trend === "number" && Number.isFinite(values.trend) ? values.trend : fallback ?? 0;
  const importance = typeof values.importance === "number" && Number.isFinite(values.importance) ? values.importance : fallback ?? 0;
  return { trend, importance };
}

function momentumScore(input: { trend: number; importance: number; at: Date; topicCount: number }, now: Date) {
  const base = input.trend * 0.6 + input.importance * 0.4;
  const daysAgo = Math.max(0, (now.getTime() - input.at.getTime()) / 86_400_000);
  const timeDecay = 1 / Math.pow(daysAgo + 1, 0.8);
  const networkMultiplier = 1 + Math.min(0.3, input.topicCount * 0.05);
  return Math.round(base * timeDecay * networkMultiplier * 10) / 10;
}

async function candidates(now: Date, recentOnly: boolean): Promise<CandidateRow[]> {
  const since = new Date(now.getTime() - 14 * 86_400_000);
  return sql<CandidateRow[]>`
    SELECT ${ITEM_COLUMNS},
      (SELECT an.output FROM analyses an WHERE an.id = p.analysis_id) AS analysis_output,
      (SELECT count(*)::int FROM topics t
        WHERE p.tags && CASE WHEN t.entity_id IS NOT NULL THEN ARRAY['entity:' || t.entity_id]::text[] ELSE t.tags END
      ) AS topic_count
    ${ITEM_FROM}
    WHERE ${selectedCondition(now)} AND p.eligible
      AND (${!recentOnly} OR p.timeline_at >= ${since})
    ORDER BY p.timeline_at DESC, p.article_id DESC
    LIMIT 200`;
}

export async function listMomentumSignals(now = new Date(), limit = 50): Promise<MomentumSignal[]> {
  let rows = await candidates(now, true);
  if (rows.length < 10) rows = await candidates(now, false);
  return rows
    .map((row) => {
      const axes = axisScores(row.analysis_output, row.score === null ? null : Number(row.score));
      const at = row.published_at ?? row.discovered_at;
      return {
        item: toFeedItemSummary(row),
        momentumScore: momentumScore({ ...axes, at, topicCount: Number(row.topic_count ?? 0) }, now),
        trendScore: axes.trend,
        importanceScore: axes.importance,
        topicCount: Number(row.topic_count ?? 0),
      };
    })
    .sort((a, b) => b.momentumScore - a.momentumScore || (b.item.score ?? 0) - (a.item.score ?? 0))
    .slice(0, Math.max(1, Math.min(100, limit)));
}
