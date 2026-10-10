import { sql } from "../db.ts";
import { selectedCondition } from "../publication/items.ts";
import type { CategoryKey } from "@evsir/contracts/taxonomy";

export interface GraphEntitySummary {
  id: string;
  name: string;
  type: string;
  description: string | null;
  aliases: string[];
  mentionCount: number;
  latestAt: string;
}

export interface GraphRelation {
  entity: GraphEntitySummary;
  kind: "co_mentioned";
  confidence: number;
  evidenceCount: number;
  latestAt: string;
}

export interface GraphNetworkRelation {
  source: string;
  target: string;
  relationType: string;
  confidence: number;
  evidenceCount: number;
  latestAt: string;
}

export interface GraphNetwork {
  entities: GraphEntitySummary[];
  relations: GraphNetworkRelation[];
}

export interface GraphEvidence {
  articleId: string;
  title: string;
  summary: string | null;
  timelineAt: string;
  storyPublicId: string | null;
}

export interface EntityGraph {
  entity: GraphEntitySummary;
  relations: GraphRelation[];
  evidence: GraphEvidence[];
}

type EntityRow = { id: string; name: string; entity_type: string; description: string | null; aliases: string[] };
type SummaryRow = EntityRow & { mention_count: number; latest_at: Date | null };

function summary(row: SummaryRow): GraphEntitySummary {
  return {
    id: row.id,
    name: row.name,
    type: row.entity_type,
    description: row.description,
    aliases: row.aliases,
    mentionCount: Number(row.mention_count),
    latestAt: row.latest_at!.toISOString(),
  };
}

export async function listGraphEntities(query = "", limit = 50, now = new Date()): Promise<GraphEntitySummary[]> {
  const take = Math.max(1, Math.min(Math.trunc(limit || 50), 100));
  const q = query.trim().slice(0, 80);
  const like = `%${q}%`;
  const rows = await sql<SummaryRow[]>`
    SELECT e.id, e.name, e.entity_type, e.description, e.aliases,
           count(DISTINCT em.article_id)::int AS mention_count, max(p.timeline_at) AS latest_at
    FROM entities e
    JOIN entity_mentions em ON em.entity_id = e.id
    JOIN publications p ON p.article_id = em.article_id AND ${selectedCondition(now)}
    WHERE e.active AND (${q} = '' OR e.id ILIKE ${like} OR e.name ILIKE ${like}
           OR array_to_string(e.aliases, ' ') ILIKE ${like})
    GROUP BY e.id
    ORDER BY mention_count DESC, latest_at DESC, e.name
    LIMIT ${take}`;
  return rows.filter((row) => row.latest_at !== null).map(summary);
}

/** Force-directed graph data, aggregated from currently visible publication evidence. */
export async function loadGraphNetwork(input: { category?: CategoryKey | null; type?: string | null; limit?: number }, now = new Date()): Promise<GraphNetwork> {
  const category = input.category ?? null;
  const entityTypes = ["company", "product", "technology", "person", "event"];
  const type = entityTypes.includes(input.type ?? "") ? input.type! : null;
  const take = Math.max(1, Math.min(Math.trunc(input.limit ?? 1200), 2000));
  const rows = await sql<Array<{ source: string; target: string; relation_type: string; evidence_count: number; latest_at: Date }>>`
    SELECT r.from_entity_id AS source, r.to_entity_id AS target, r.relation_type,
      count(DISTINCT p.article_id)::int AS evidence_count, max(p.timeline_at) AS latest_at
    FROM entity_relations r
    JOIN publications p ON p.article_id = r.article_id AND ${selectedCondition(now)} AND p.eligible
    JOIN entities source_entity ON source_entity.id = r.from_entity_id AND source_entity.active
    JOIN entities target_entity ON target_entity.id = r.to_entity_id AND target_entity.active
    WHERE (${category}::text IS NULL OR p.category = ${category})
      AND (${type}::text IS NULL OR (source_entity.entity_type = ${type} AND target_entity.entity_type = ${type}))
    GROUP BY r.from_entity_id, r.to_entity_id, r.relation_type
    ORDER BY evidence_count DESC, latest_at DESC, source, target
    LIMIT ${take}`;
  const ids = [...new Set(rows.flatMap((row) => [row.source, row.target]))];
  const connectedRows = ids.length ? await sql<SummaryRow[]>`
    SELECT e.id, e.name, e.entity_type, e.description, e.aliases,
      count(DISTINCT em.article_id)::int AS mention_count, max(p.timeline_at) AS latest_at
    FROM entities e JOIN entity_mentions em ON em.entity_id = e.id
    JOIN publications p ON p.article_id = em.article_id AND ${selectedCondition(now)} AND p.eligible
    WHERE e.active AND e.id = ANY(${ids}::text[]) AND (${category}::text IS NULL OR p.category = ${category})
    GROUP BY e.id ORDER BY e.name` : [];
  const visibleRows = await sql<SummaryRow[]>`
    SELECT e.id, e.name, e.entity_type, e.description, e.aliases,
      count(DISTINCT em.article_id)::int AS mention_count, max(p.timeline_at) AS latest_at
    FROM entities e JOIN entity_mentions em ON em.entity_id = e.id
    JOIN publications p ON p.article_id = em.article_id AND ${selectedCondition(now)} AND p.eligible
    WHERE e.active AND (${category}::text IS NULL OR p.category = ${category})
      AND (${type}::text IS NULL OR e.entity_type = ${type})
    GROUP BY e.id ORDER BY mention_count DESC, latest_at DESC, e.name LIMIT ${take}`;
  const byId = new Map([...connectedRows, ...visibleRows].filter((row) => row.latest_at !== null).map((row) => [row.id, summary(row)]));
  const relations = rows.filter((row) => byId.has(row.source) && byId.has(row.target)).map((row) => ({
    source: row.source,
    target: row.target,
    relationType: row.relation_type,
    confidence: 0.8,
    evidenceCount: Number(row.evidence_count),
    latestAt: row.latest_at.toISOString(),
  }));
  return { entities: [...byId.values()], relations };
}

export async function loadEntityGraph(id: string, now = new Date()): Promise<EntityGraph | null> {
  const [row] = await sql<EntityRow[]>`SELECT id, name, entity_type, description, aliases FROM entities WHERE id = ${id} AND active`;
  if (!row) return null;

  const [rootStats, relationRows, evidenceRows] = await Promise.all([
    sql<{ mention_count: number; latest_at: Date | null }[]>`
      SELECT count(DISTINCT em.article_id)::int AS mention_count, max(p.timeline_at) AS latest_at
      FROM entity_mentions em JOIN publications p ON p.article_id = em.article_id AND ${selectedCondition(now)}
      WHERE em.entity_id = ${id}`,
    sql<Array<SummaryRow & { relation_type: "co_mentioned"; evidence_count: number; evidence_latest_at: Date; evidence_article_id: string; evidence_title: string }>>`
      WITH visible_mentions AS (
        SELECT em.entity_id, em.article_id, p.timeline_at, p.title
        FROM entity_mentions em
        JOIN publications p ON p.article_id = em.article_id AND ${selectedCondition(now)}
      ), mention_stats AS (
        SELECT entity_id, count(DISTINCT article_id)::int AS mention_count, max(timeline_at) AS latest_at
        FROM visible_mentions GROUP BY entity_id
      ), relation_stats AS (
        SELECT entity_id, relation_type, count(DISTINCT article_id)::int AS evidence_count, max(timeline_at) AS latest_at,
          (array_agg(article_id ORDER BY timeline_at DESC, article_id DESC))[1] AS evidence_article_id,
          (array_agg(title ORDER BY timeline_at DESC, article_id DESC))[1] AS evidence_title
        FROM (
          SELECT r.to_entity_id AS entity_id, r.relation_type, r.article_id, vm.timeline_at, vm.title
          FROM entity_relations r JOIN visible_mentions vm ON vm.article_id = r.article_id
          WHERE r.from_entity_id = ${id}
          UNION ALL
          SELECT r.from_entity_id AS entity_id, r.relation_type, r.article_id, vm.timeline_at, vm.title
          FROM entity_relations r JOIN visible_mentions vm ON vm.article_id = r.article_id
          WHERE r.to_entity_id = ${id}
        ) shared
        GROUP BY entity_id, relation_type
      )
      SELECT e.id, e.name, e.entity_type, e.description, e.aliases,
             ms.mention_count, ms.latest_at, rs.relation_type, rs.evidence_count, rs.latest_at AS evidence_latest_at,
             rs.evidence_article_id, rs.evidence_title
      FROM relation_stats rs
      JOIN entities e ON e.id = rs.entity_id
      JOIN mention_stats ms ON ms.entity_id = e.id
      WHERE e.active
      ORDER BY rs.evidence_count DESC, rs.latest_at DESC, e.name
      LIMIT 32`,
    sql<Array<{ article_id: string; title: string; summary: string | null; source_name: string; timeline_at: Date; story_public_id: string | null }>>`
      SELECT p.article_id, p.title, p.summary, s.name AS source_name, p.timeline_at, st.public_id::text AS story_public_id
      FROM entity_mentions em
      JOIN publications p ON p.article_id = em.article_id AND ${selectedCondition(now)}
      JOIN sources s ON s.id = p.source_id
      LEFT JOIN stories st ON st.id = p.story_id AND st.merged_into IS NULL
      WHERE em.entity_id = ${id}
      ORDER BY p.timeline_at DESC, p.article_id DESC
      LIMIT 30`,
  ]);

  const stats = rootStats[0];
  if (!stats?.latest_at) return null;
  const entity = summary({ ...row, mention_count: stats.mention_count, latest_at: stats.latest_at });
  return {
    entity,
    relations: relationRows.filter((r) => r.latest_at !== null).map((r) => ({
      entity: summary(r), kind: r.relation_type, confidence: 0.8, evidenceCount: Number(r.evidence_count), latestAt: r.evidence_latest_at.toISOString(),
      sourceArticle: { id: r.evidence_article_id, title: r.evidence_title },
    })),
    evidence: evidenceRows.map((r) => ({
      articleId: r.article_id, title: r.title, summary: r.summary, sourceName: r.source_name, timelineAt: r.timeline_at.toISOString(), storyPublicId: r.story_public_id,
    })),
  };
}
