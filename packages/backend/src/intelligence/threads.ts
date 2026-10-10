// Entity-centric news threads, matching EVSir's entity → ordered signals model while using
// EVSir's existing publication, entity mention, and story data.
import type { FeedItemSummary } from "@evsir/contracts/site";
import { sql } from "../db.ts";
import { ITEM_COLUMNS, ITEM_FROM, selectedCondition, toFeedItemSummary, type ItemRow } from "../publication/items.ts";
import { loadTopic, topicMatchTags } from "../publication/topics.ts";

export interface ThreadPreview {
  articleId: string;
  title: string;
  sourceName: string;
  publishedAt: string;
}

export interface ThreadSummary {
  slug: string;
  name: string;
  group: "company" | "field" | "genre";
  description: string;
  itemCount: number;
  latestAt: string | null;
  preview: ThreadPreview[];
}

export interface ThreadDetail {
  thread: ThreadSummary;
  signals: FeedItemSummary[];
}

/** Topic/story progress is retained for the trend report's related-event rail. */
export interface ThreadEntry {
  key: string;
  storyPublicId: string | null;
  title: string;
  summary: string | null;
  latestArticleId: string;
  latestAt: string;
  reportCount: number;
}

function groupOf(type: string): ThreadSummary["group"] {
  if (type === "technology") return "field";
  if (type === "event") return "genre";
  return "company";
}

function descriptionOf(name: string, description: string | null) {
  return description?.trim() || `围绕“${name}”关联主体，按时间追踪已发布精选信号。`;
}

export async function listThreads(now = new Date()): Promise<ThreadSummary[]> {
  const rows = await sql<Array<{
    id: string; name: string; entity_type: string; description: string | null; item_count: number; latest_at: Date;
  }>>`
    SELECT e.id, e.name, e.entity_type, e.description,
      count(DISTINCT p.article_id)::int AS item_count, max(p.timeline_at) AS latest_at
    FROM entities e
    JOIN entity_mentions em ON em.entity_id = e.id
    JOIN publications p ON p.article_id = em.article_id AND ${selectedCondition(now)} AND p.eligible
    WHERE e.active
    GROUP BY e.id
    HAVING count(DISTINCT p.article_id) >= 2
    ORDER BY latest_at DESC, item_count DESC, e.name
    LIMIT 100`;
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const previewRows = await sql<Array<{ entity_id: string; article_id: string; title: string; source_name: string; timeline_at: Date }>>`
    WITH visible AS (
      SELECT em.entity_id, p.article_id, p.title, s.name AS source_name, p.timeline_at,
        row_number() OVER (PARTITION BY em.entity_id ORDER BY p.timeline_at ASC, p.article_id ASC) AS position
      FROM entity_mentions em
      JOIN publications p ON p.article_id = em.article_id AND ${selectedCondition(now)} AND p.eligible
      JOIN sources s ON s.id = p.source_id
      WHERE em.entity_id = ANY(${ids}::text[])
    )
    SELECT entity_id, article_id, title, source_name, timeline_at FROM visible
    WHERE position <= 3 ORDER BY entity_id, timeline_at ASC, article_id ASC`;
  const previewByEntity = new Map<string, ThreadPreview[]>();
  for (const row of previewRows) {
    const previews = previewByEntity.get(row.entity_id) ?? [];
    previews.push({ articleId: row.article_id, title: row.title, sourceName: row.source_name, publishedAt: row.timeline_at.toISOString() });
    previewByEntity.set(row.entity_id, previews);
  }

  return rows.map((row) => ({
    slug: row.id,
    name: row.name,
    group: groupOf(row.entity_type),
    description: descriptionOf(row.name, row.description),
    itemCount: Number(row.item_count),
    latestAt: row.latest_at.toISOString(),
    preview: previewByEntity.get(row.id) ?? [],
  }));
}

export async function loadThread(slug: string, now = new Date()): Promise<ThreadDetail | null> {
  const [entity] = await sql<Array<{ id: string; name: string; entity_type: string; description: string | null }>>`
    SELECT id, name, entity_type, description FROM entities WHERE id = ${slug} AND active`;
  if (!entity) return null;
  const rows = await sql<ItemRow[]>`
    WITH timeline AS (
      SELECT p.article_id, p.timeline_at
      FROM entity_mentions em JOIN publications p ON p.article_id = em.article_id
      WHERE em.entity_id = ${slug} AND ${selectedCondition(now)} AND p.eligible
      ORDER BY p.timeline_at ASC, p.article_id ASC
    )
    SELECT ${ITEM_COLUMNS} ${ITEM_FROM}
    WHERE p.article_id IN (SELECT article_id FROM timeline)
    ORDER BY p.timeline_at ASC, p.article_id ASC`;
  const latest = rows.reduce<Date | null>((value, row) => !value || row.timeline_at > value ? row.timeline_at : value, null);
  const thread: ThreadSummary = {
    slug: entity.id,
    name: entity.name,
    group: groupOf(entity.entity_type),
    description: descriptionOf(entity.name, entity.description),
    itemCount: rows.length,
    latestAt: latest?.toISOString() ?? null,
    preview: rows.slice(0, 3).map((row) => ({ articleId: row.id, title: row.title, sourceName: row.source_name, publishedAt: row.timeline_at.toISOString() })),
  };
  return { thread, signals: rows.map(toFeedItemSummary) };
}

export async function loadTopicThread(slug: string, now = new Date()): Promise<{ entries: ThreadEntry[] } | null> {
  const topic = await loadTopic(slug);
  if (!topic) return null;
  const rows = await sql<Array<{
    cluster_key: string; story_public_id: string | null; title: string; summary: string | null;
    article_id: string; timeline_at: Date; report_count: number;
  }>>`
    WITH visible AS (
      SELECT p.article_id, p.title, p.summary, p.timeline_at, p.story_id,
        st.public_id::text AS story_public_id, st.title AS story_title, st.digest,
        coalesce(st.public_id::text, 'article:' || p.article_id) AS cluster_key
      FROM publications p
      LEFT JOIN stories st ON st.id = p.story_id AND st.merged_into IS NULL
      WHERE ${selectedCondition(now)} AND p.tags && ${topicMatchTags(topic)}::text[]
        AND p.timeline_at >= ${new Date(now.getTime() - 90 * 86400_000)}
    ), ranked AS (
      SELECT *, count(*) OVER (PARTITION BY cluster_key)::int AS report_count,
        row_number() OVER (PARTITION BY cluster_key ORDER BY timeline_at DESC, article_id DESC) AS position
      FROM visible
    )
    SELECT cluster_key, story_public_id, coalesce(story_title, title) AS title,
      coalesce(nullif(digest, ''), summary) AS summary, article_id, timeline_at, report_count
    FROM ranked WHERE position = 1 ORDER BY timeline_at DESC, article_id DESC LIMIT 80`;
  return { entries: rows.map((row) => ({
    key: row.cluster_key, storyPublicId: row.story_public_id, title: row.title, summary: row.summary,
    latestArticleId: row.article_id, latestAt: row.timeline_at.toISOString(), reportCount: Number(row.report_count),
  })) };
}
