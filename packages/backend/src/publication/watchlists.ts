import type { FeedItemSummary } from "@evsir/contracts/site";
import { sql } from "../db.ts";
import { fetchItemsByIds, selectedCondition, toFeedItemSummary } from "./items.ts";

export interface WatchlistMatch {
  item: FeedItemSummary;
  originalUrl: string;
}

export interface WatchlistActivity {
  matches: WatchlistMatch[];
  dailyCounts: Array<{ day: string; count: number }>;
  sevenDayTotal: number;
}

function beijingDay(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function lastSevenDays(now: Date) {
  const today = beijingDay(now);
  const start = new Date(`${today}T00:00:00+08:00`);
  start.setUTCDate(start.getUTCDate() - 6);
  return {
    start,
    days: Array.from({ length: 7 }, (_, index) => beijingDay(new Date(start.getTime() + index * 86_400_000))),
  };
}

/** Recent selected public coverage and its daily volume for one user watch term. */
export async function loadWatchlistActivity(term: string, now = new Date()): Promise<WatchlistActivity> {
  const { start, days } = lastSevenDays(now);
  const matchesCondition = sql`(
    p.tags @> ARRAY[${term}]::text[]
    OR strpos(lower(p.title), lower(${term})) > 0
    OR strpos(lower(coalesce(p.summary, '')), lower(${term})) > 0
  )`;
  const [items, counts] = await Promise.all([
    sql<{ id: string; original_url: string }[]>`
      SELECT p.article_id AS id, p.url AS original_url
      FROM publications p
      WHERE ${selectedCondition(now)} AND ${matchesCondition}
      ORDER BY p.timeline_at DESC, p.article_id DESC
      LIMIT 5`,
    sql<{ day: string; count: number }[]>`
      SELECT to_char((p.timeline_at AT TIME ZONE 'Asia/Shanghai')::date, 'YYYY-MM-DD') AS day,
             count(*)::int AS count
      FROM publications p
      WHERE ${selectedCondition(now)} AND ${matchesCondition} AND p.timeline_at >= ${start}
      GROUP BY (p.timeline_at AT TIME ZONE 'Asia/Shanghai')::date`,
  ]);
  const itemRows = await fetchItemsByIds(items.map((item) => item.id));
  const countByDay = new Map(counts.map((row) => [row.day, Number(row.count)]));
  const dailyCounts = days.map((day) => ({ day, count: countByDay.get(day) ?? 0 }));

  return {
    matches: items.flatMap((match) => {
      const row = itemRows.get(match.id);
      return row ? [{ item: toFeedItemSummary(row), originalUrl: match.original_url }] : [];
    }),
    dailyCounts,
    sevenDayTotal: dailyCounts.reduce((sum, point) => sum + point.count, 0),
  };
}
