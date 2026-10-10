import { addDays, beijingDate, beijingMidnight } from "@evsir/contracts/time";
import { sql } from "../db.ts";
import { selectedCondition } from "../publication/items.ts";
import { listTopics, topicMatchTags } from "../publication/topics.ts";

export interface TopicActivity {
  slug: string;
  itemCount: number;
  latestAt: string | null;
  dailyCounts: Array<{ date: string; count: number }>;
}

/** Counts distinct selected public articles against the curated topic vocabulary, in Beijing days. */
export async function loadTopicActivity(now = new Date()): Promise<TopicActivity[]> {
  const today = beijingDate(now);
  const dates = Array.from({ length: 14 }, (_, index) => addDays(today, index - 13));
  const start = beijingMidnight(dates[0]!);
  const [configuredTopics, entities, rows] = await Promise.all([
    listTopics(),
    sql<Array<{ id: string; name: string }>>`SELECT id, name FROM entities WHERE active AND entity_type IN ('company', 'product', 'technology', 'event') ORDER BY name`,
    sql<{ tags: string[]; timeline_at: Date }[]>`
      SELECT p.tags, p.timeline_at FROM publications p
      WHERE ${selectedCondition(now)} AND p.timeline_at >= ${start}
      ORDER BY p.timeline_at DESC`,
  ]);

  const configuredEntityIds = new Set(configuredTopics.flatMap((topic) => topic.entity_id ? [topic.entity_id] : []));
  const topics = [
    ...configuredTopics.map((topic) => ({ slug: topic.slug, matchTags: topicMatchTags(topic) })),
    ...entities.filter((entity) => !configuredEntityIds.has(entity.id)).map((entity) => ({ slug: entity.id, matchTags: [`entity:${entity.id}`] })),
  ];

  return topics.map((topic) => {
    const matching = new Set(topic.matchTags);
    const counts = new Map(dates.map((date) => [date, 0]));
    let latestAt: Date | null = null;
    let itemCount = 0;
    for (const row of rows) {
      if (!row.tags.some((tag) => matching.has(tag))) continue;
      const date = beijingDate(row.timeline_at);
      counts.set(date, (counts.get(date) ?? 0) + 1);
      latestAt ??= row.timeline_at;
      itemCount++;
    }
    return {
      slug: topic.slug,
      itemCount,
      latestAt: latestAt?.toISOString() ?? null,
      dailyCounts: dates.map((date) => ({ date, count: counts.get(date) ?? 0 })),
    };
  });
}
