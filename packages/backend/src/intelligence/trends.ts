import { listTopics, loadTopic, loadTopicPage, type TopicRow } from "../publication/topics.ts";
import type { FeedItemSummary } from "@evsir/contracts/site";
import { sql } from "../db.ts";
import { selectedCondition } from "../publication/items.ts";
import { ITEM_COLUMNS, ITEM_FROM, toFeedItemSummary, type ItemRow } from "../publication/items.ts";
import { loadTopicThread, type ThreadEntry } from "./threads.ts";
import { loadTopicActivity, type TopicActivity } from "./topic-activity.ts";

export type TrendDirection = "up" | "down" | "flat" | "new";

export interface TopicTrend {
  slug: string;
  name: string;
  group: "company" | "field" | "genre";
  description: string;
  recentCount: number;
  previousCount: number;
  changeCount: number;
  changePercent: number | null;
  direction: TrendDirection;
  dailyCounts: TopicActivity["dailyCounts"];
  latestAt: string | null;
}

export interface TrendDetail {
  trend: TopicTrend;
  developments: ThreadEntry[];
  signals: FeedItemSummary[];
}

type TrendTopic = Pick<TopicRow, "slug" | "name" | "grp" | "definition">;

function fromActivity(topic: TrendTopic, activity: TopicActivity): TopicTrend {
  const previousCount = activity.dailyCounts.slice(0, 7).reduce((sum, day) => sum + day.count, 0);
  const recentCount = activity.dailyCounts.slice(7).reduce((sum, day) => sum + day.count, 0);
  const changeCount = recentCount - previousCount;
  const direction: TrendDirection = previousCount === 0 ? (recentCount > 0 ? "new" : "flat") : changeCount > 0 ? "up" : changeCount < 0 ? "down" : "flat";
  return {
    slug: topic.slug,
    name: topic.name,
    group: topic.grp,
    description: topic.definition,
    recentCount,
    previousCount,
    changeCount,
    changePercent: previousCount === 0 ? null : Math.round((changeCount / previousCount) * 100),
    direction,
    dailyCounts: activity.dailyCounts,
    latestAt: activity.latestAt,
  };
}

function entityGroup(type: string): TrendTopic["grp"] {
  return type === "technology" ? "field" : type === "event" ? "genre" : "company";
}

async function loadEntityTrendTopic(slug: string): Promise<TrendTopic | null> {
  const [entity] = await sql<Array<{ id: string; name: string; entity_type: string }>>`
    SELECT id, name, entity_type FROM entities WHERE id = ${slug} AND active
      AND entity_type IN ('company', 'product', 'technology', 'event')`;
  return entity ? { slug: entity.id, name: entity.name, grp: entityGroup(entity.entity_type), definition: `追踪“${entity.name}”相关的已发布精选信号。` } : null;
}

export async function loadTrendTopic(slug: string): Promise<TrendTopic | null> {
  return await loadTopic(slug) ?? await loadEntityTrendTopic(slug);
}

async function loadEntitySignals(slug: string, now: Date): Promise<FeedItemSummary[]> {
  const rows = await sql<ItemRow[]>`
    SELECT ${ITEM_COLUMNS} ${ITEM_FROM}
    WHERE ${selectedCondition(now)} AND p.eligible AND p.tags @> ${[`entity:${slug}`]}::text[]
    ORDER BY p.timeline_at DESC, p.article_id DESC LIMIT 20`;
  return rows.map(toFeedItemSummary);
}

/** Activity is computed from articles readers can currently see, rather than a delayed worker snapshot. */
export async function listTrends(now = new Date()): Promise<TopicTrend[]> {
  const [configuredTopics, entities, activity] = await Promise.all([
    listTopics(),
    sql<Array<{ id: string; name: string; entity_type: string }>>`SELECT id, name, entity_type FROM entities WHERE active AND entity_type IN ('company', 'product', 'technology', 'event') ORDER BY name`,
    loadTopicActivity(now),
  ]);
  const configuredEntityIds = new Set(configuredTopics.flatMap((topic) => topic.entity_id ? [topic.entity_id] : []));
  const topics: TrendTopic[] = [
    ...configuredTopics,
    ...entities.filter((entity) => !configuredEntityIds.has(entity.id)).map((entity) => ({
      slug: entity.id,
      name: entity.name,
      grp: entityGroup(entity.entity_type),
      definition: `追踪“${entity.name}”相关的已发布精选信号。`,
    })),
  ];
  const bySlug = new Map(activity.map((row) => [row.slug, row]));
  return topics
    .map((topic) => fromActivity(topic, bySlug.get(topic.slug) ?? { slug: topic.slug, itemCount: 0, latestAt: null, dailyCounts: [] }))
    .filter((trend) => trend.recentCount > 0 || trend.previousCount > 0)
    .sort((a, b) => b.recentCount - a.recentCount || b.changeCount - a.changeCount || a.name.localeCompare(b.name));
}

export async function loadTrend(slug: string, now = new Date()): Promise<TrendDetail | null> {
  const [configuredTopic, activity] = await Promise.all([loadTopic(slug), loadTopicActivity(now)]);
  const topic: TrendTopic | null = configuredTopic ?? await loadEntityTrendTopic(slug);
  if (!topic) return null;
  const [thread, page] = await Promise.all([
    configuredTopic ? loadTopicThread(slug, now) : Promise.resolve(null),
    configuredTopic ? loadTopicPage(slug, 1, now) : Promise.resolve(null),
  ]);
  const topicActivity = activity.find((row) => row.slug === slug)!;
  const signals = configuredTopic ? page?.items ?? [] : await loadEntitySignals(slug, now);
  return { trend: fromActivity(topic, topicActivity), developments: thread?.entries ?? [], signals };
}
