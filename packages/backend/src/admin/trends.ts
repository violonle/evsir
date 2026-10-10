import { loadTrend, listTrends } from "../intelligence/trends.ts";

export async function trendsOverview(input: { q?: string; slug?: string }, now = new Date()) {
  const all = await listTrends(now);
  const q = input.q?.trim().toLocaleLowerCase().slice(0, 80) ?? "";
  const trends = q
    ? all.filter((trend) => `${trend.name} ${trend.slug} ${trend.group} ${trend.description}`.toLocaleLowerCase().includes(q))
    : all;
  const selected = input.slug && trends.some((trend) => trend.slug === input.slug)
    ? await loadTrend(input.slug, now)
    : null;
  return {
    generatedAt: now.toISOString(),
    stats: {
      total: all.length,
      rising: all.filter((trend) => trend.direction === "up").length,
      new: all.filter((trend) => trend.direction === "new").length,
      falling: all.filter((trend) => trend.direction === "down").length,
    },
    trends,
    selected,
  };
}
