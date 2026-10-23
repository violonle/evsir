import { sql } from "../db.ts";
import { latestHotRanking } from "../events/hot-read.ts";

export interface NegativeHotNewsItem {
  id: string;
  title: string;
  summary: string | null;
  sourceName: string;
  originalUrl: string;
  publishedAt: string;
  storyPublicId: string;
  storyTitle: string;
  rank: number;
  heat: number;
  negativeOpinionCount: number;
}

/** Recent public articles explicitly marked 利空, ordered by their current event heat. */
export async function loadNegativeHotNews(limit = 5, now = new Date()): Promise<NegativeHotNewsItem[]> {
  const ranking = await latestHotRanking();
  if (!ranking?.entries.length) return [];
  const entries = ranking.entries;
  const storyIds = entries.map((entry) => entry.storyId);
  const byStoryId = new Map(entries.map((entry) => [entry.storyId, entry]));
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const rows = await sql<Array<{
    story_id: number;
    story_public_id: string;
    story_title: string;
    article_id: string;
    title: string;
    summary: string | null;
    original_url: string;
    source_name: string;
    published_at: Date;
    negative_opinion_count: number;
  }>>`
    SELECT s.id AS story_id, s.public_id::text AS story_public_id, s.title AS story_title,
           p.article_id, p.title, p.summary, p.url AS original_url, src.name AS source_name,
           coalesce(p.published_at, p.discovered_at) AS published_at,
           count(DISTINCT opinion.id)::int AS negative_opinion_count
    FROM stories s
    JOIN facts f ON f.story_id = s.id
    JOIN fact_articles fa ON fa.fact_id = f.id
    JOIN publications p ON p.article_id = fa.article_id
    JOIN sources src ON src.id = p.source_id AND src.participation_mode = 'editorial'
    JOIN article_opinions opinion ON opinion.article_id = p.article_id AND opinion.industry_tag = ${"利空"}
    WHERE s.id = ANY(${storyIds}::bigint[])
      AND p.visibility = 'public'
      AND (NOT p.selected OR p.visible_after <= ${now})
      AND coalesce(p.published_at, p.discovered_at) >= ${since}
    GROUP BY s.id, s.public_id, s.title, p.article_id, p.title, p.summary, p.url,
             src.name, p.published_at, p.discovered_at`;

  const ranked = rows.flatMap((row) => {
    const entry = byStoryId.get(Number(row.story_id));
    return entry ? [{
      id: row.article_id,
      title: row.title,
      summary: row.summary,
      sourceName: row.source_name,
      originalUrl: row.original_url,
      publishedAt: row.published_at.toISOString(),
      storyPublicId: row.story_public_id,
      storyTitle: row.story_title,
      rank: entry.rank,
      heat: entry.heat,
      negativeOpinionCount: row.negative_opinion_count,
    }] : [];
  }).sort((a, b) => a.rank - b.rank || Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  const seen = new Set<string>();
  return ranked.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  }).slice(0, Math.min(Math.max(limit, 1), 5));
}
