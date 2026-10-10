import { sql } from "../db.ts";
import { indexEntityGraphBacklog, rebuildEntityGraphIndex } from "../intelligence/entities.ts";
import { loadEntityGraph, listGraphEntities, loadGraphNetwork } from "../intelligence/graph.ts";
import { loadThread, listThreads } from "../intelligence/threads.ts";
import { selectedCondition } from "../publication/items.ts";
import { audit } from "./auth.ts";

export async function graphThreadsOverview(input: { q?: string; entity?: string; thread?: string }, now = new Date()) {
  const [stats, entities, threads, network] = await Promise.all([
    sql<{ entity_count: number; public_entity_count: number; public_relation_count: number; graph_backlog_count: number }[]>`
      SELECT
        (SELECT count(*)::int FROM entities WHERE active) AS entity_count,
        (SELECT count(DISTINCT em.entity_id)::int FROM entity_mentions em
          JOIN entities e ON e.id = em.entity_id AND e.active
          JOIN publications p ON p.article_id = em.article_id AND ${selectedCondition(now)}) AS public_entity_count,
        (SELECT count(*)::int FROM entity_relations r
          JOIN entities a ON a.id = r.from_entity_id AND a.active
          JOIN entities b ON b.id = r.to_entity_id AND b.active
          JOIN publications p ON p.article_id = r.article_id AND ${selectedCondition(now)}) AS public_relation_count,
        (SELECT count(*)::int FROM publications WHERE entity_graph_indexed_at IS NULL) AS graph_backlog_count`,
    listGraphEntities(input.q ?? "", 100, now),
    listThreads(now),
    loadGraphNetwork({ limit: 2000 }, now),
  ]);
  const counts = stats[0]!;
  const [entity, thread] = await Promise.all([
    input.entity ? loadEntityGraph(input.entity, now) : null,
    input.thread ? loadThread(input.thread, now) : null,
  ]);
  return {
    generatedAt: now.toISOString(),
    stats: {
      entityCount: Number(counts.entity_count),
      publicEntityCount: Number(counts.public_entity_count),
      publicRelationCount: Number(counts.public_relation_count),
      graphBacklogCount: Number(counts.graph_backlog_count),
      threadCount: threads.length,
    },
    entities,
    network,
    entity,
    threads,
    thread,
  };
}

/** Manual, bounded rebuild from current publication data. Threads are derived from these mentions. */
export async function rebuildGraphEvidence(input: { limit?: number; reason: string }, actor: string) {
  if (!input.reason?.trim()) throw new Error("reason is required");
  const result = await rebuildEntityGraphIndex(input.limit ?? 500);
  await audit(actor, "intelligence.graph.rebuild", "graph:network", input.reason, null, result);
  return result;
}

/** Explicit, bounded repair for publication rows that have never had graph evidence indexed. */
export async function reindexGraphBacklog(input: { limit?: number; reason: string }, actor: string) {
  if (!input.reason?.trim()) throw new Error("reason is required");
  const requested = Number(input.limit ?? 200);
  const limit = Number.isFinite(requested) ? Math.max(1, Math.min(500, Math.trunc(requested))) : 200;
  const indexed = await indexEntityGraphBacklog(limit);
  const [pending] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM publications WHERE entity_graph_indexed_at IS NULL`;
  const result = { indexed, remaining: Number(pending?.count ?? 0), limit };
  await audit(actor, "intelligence.graph.reindex", "graph:backlog", input.reason, null, result);
  return result;
}
