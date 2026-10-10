import { ENTITIES } from "@evsir/industry/taxonomy";
import { sql, type Db } from "../db.ts";
import { sha256 } from "../lib/ids.ts";

const BACKFILL_BATCH = 500;
export const GRAPH_ENTITY_TYPES = ["product", "technology", "person", "event"] as const;
export type GraphEntityType = typeof GRAPH_ENTITY_TYPES[number];
export interface GraphEntityCandidate { name: string; type: GraphEntityType }

const graphEntityTypeSet = new Set<string>(GRAPH_ENTITY_TYPES);

function normalizeEntityName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  return name && [...name].length <= 120 ? name : null;
}

function entityKey(entity: GraphEntityCandidate): string {
  return `${entity.type}:${entity.name.normalize("NFKC").toLocaleLowerCase("zh-CN")}`;
}

/** Stable, type-scoped IDs keep article-derived entities addressable by the existing graph routes. */
export function graphEntityId(entity: GraphEntityCandidate): string {
  return `${entity.type}-${sha256(entityKey(entity)).slice(0, 24)}`;
}

export function normalizeGraphEntities(value: unknown): GraphEntityCandidate[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: GraphEntityCandidate[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    const name = normalizeEntityName(candidate.name);
    if (!name || typeof candidate.type !== "string" || !graphEntityTypeSet.has(candidate.type)) continue;
    const entity = { name, type: candidate.type as GraphEntityType };
    const key = entityKey(entity);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(entity);
    if (result.length === 20) break;
  }
  return result;
}

/** Seeds missing canonical subjects without overwriting admin-managed names, types, aliases, or active state. */
export async function seedEntities(db: Db = sql): Promise<number> {
  for (const [id, entity] of Object.entries(ENTITIES)) {
    await db`
      INSERT INTO entities (id, name, entity_type, aliases)
      VALUES (${id}, ${entity.name}, 'company', ${entity.aliases})
      ON CONFLICT (id) DO NOTHING`;
  }
  return Object.keys(ENTITIES).length;
}

function subjectIds(tags: string[]): string[] {
  const ids = new Set<string>();
  for (const tag of tags) {
    if (!tag.startsWith("entity:")) continue;
    const id = tag.slice("entity:".length);
    if (/^[a-z0-9][a-z0-9-]{0,79}$/.test(id)) ids.add(id);
  }
  return [...ids].sort();
}

/** Replaces one article's graph evidence inside the publication transaction. */
export async function syncEntityGraphForArticle(db: Db, articleId: string, tags: string[], graphEntityInput?: unknown): Promise<void> {
  const graphEntities = normalizeGraphEntities(graphEntityInput);
  const graphEntityIds = new Map<string, string>();
  if (graphEntities.length) {
    const types = graphEntities.map((entity) => entity.type);
    const names = graphEntities.map((entity) => entity.name.normalize("NFKC").toLocaleLowerCase("zh-CN"));
    const existing = await db<Array<{ id: string; entity_type: string; normalized_name: string }>>`
      SELECT e.id, e.entity_type, lower(e.name) AS normalized_name
      FROM entities e
      JOIN unnest(${types}::text[], ${names}::text[]) AS requested(entity_type, normalized_name)
        ON e.entity_type = requested.entity_type AND lower(e.name) = requested.normalized_name
      ORDER BY e.entity_type, lower(e.name), e.active DESC, e.id`;
    for (const row of existing) {
      const key = `${row.entity_type}:${row.normalized_name.normalize("NFKC").toLocaleLowerCase("zh-CN")}`;
      if (!graphEntityIds.has(key)) graphEntityIds.set(key, row.id);
    }

    const missing = graphEntities.filter((entity) => !graphEntityIds.has(entityKey(entity)));
    if (missing.length) {
      const ids = missing.map(graphEntityId);
      await db`INSERT INTO entities (id, name, entity_type)
        SELECT requested.id, requested.name, requested.entity_type
        FROM unnest(${ids}::text[], ${missing.map((entity) => entity.name)}::text[], ${missing.map((entity) => entity.type)}::text[])
          AS requested(id, name, entity_type)
        ON CONFLICT (id) DO NOTHING`;
      for (let i = 0; i < missing.length; i += 1) graphEntityIds.set(entityKey(missing[i]!), ids[i]!);
    }
  }

  const candidates = subjectIds(tags);
  const known = candidates.length
    ? await db<{ id: string }[]>`SELECT id FROM entities WHERE id = ANY(${candidates}::text[]) ORDER BY id`
    : [];
  const ids = [...new Set([...known.map((row) => row.id), ...graphEntityIds.values()])].sort();

  await db`DELETE FROM entity_relations WHERE article_id = ${articleId}`;
  await db`DELETE FROM entity_mentions WHERE article_id = ${articleId}`;

  if (ids.length) {
    await db`INSERT INTO entity_mentions (entity_id, article_id)
             SELECT id, ${articleId} FROM entities WHERE id = ANY(${ids}::text[])
             ON CONFLICT (entity_id, article_id) DO NOTHING`;
    const fromIds: string[] = [];
    const toIds: string[] = [];
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        fromIds.push(ids[i]!);
        toIds.push(ids[j]!);
      }
    }
    if (fromIds.length) {
      await db`INSERT INTO entity_relations (from_entity_id, to_entity_id, article_id)
               SELECT pairs.from_id, pairs.to_id, ${articleId}
               FROM unnest(${fromIds}::text[], ${toIds}::text[]) AS pairs(from_id, to_id)
               ON CONFLICT (from_entity_id, to_entity_id, article_id) DO NOTHING`;
    }
  }
  await db`UPDATE publications SET entity_graph_indexed_at = now()
           WHERE article_id = ${articleId} AND entity_graph_indexed_at IS NULL`;
}

/** Re-runnable migration backfill for articles that were published before graph indexing existed. */
export async function indexEntityGraphBacklog(limit = 50_000): Promise<number> {
  const max = Number.isFinite(limit) ? Math.max(1, Math.min(Math.trunc(limit), 500_000)) : 50_000;
  let indexed = 0;
  while (indexed < max) {
    const processed = await sql.begin(async (tx) => {
      const rows = await tx<{ article_id: string; tags: string[]; graph_entities: unknown }[]>`
        SELECT p.article_id, p.tags, a.output->'graphEntities' AS graph_entities
        FROM publications p LEFT JOIN analyses a ON a.id = p.analysis_id
        WHERE p.entity_graph_indexed_at IS NULL
        ORDER BY p.timeline_at, p.article_id
        LIMIT ${Math.min(BACKFILL_BATCH, max - indexed)}
        FOR UPDATE OF p SKIP LOCKED`;
      for (const row of rows) await syncEntityGraphForArticle(tx, row.article_id, row.tags, row.graph_entities);
      return rows.length;
    });
    if (processed === 0) break;
    indexed += processed;
  }
  return indexed;
}

/** Rebuilds existing graph evidence from the current publication tags; no model or collector calls. */
export async function rebuildEntityGraphIndex(limit = 500): Promise<{ processed: number }> {
  const max = Number.isFinite(limit) ? Math.max(1, Math.min(Math.trunc(limit), 2000)) : 500;
  const selected = await sql<Array<{ article_id: string; tags: string[]; graph_entities: unknown }>>`
    SELECT p.article_id, p.tags, a.output->'graphEntities' AS graph_entities
    FROM publications p LEFT JOIN analyses a ON a.id = p.analysis_id
    WHERE p.visibility = 'public' AND p.eligible
    ORDER BY p.timeline_at DESC, p.article_id DESC LIMIT ${max}`;
  const ids = selected.map((row) => row.article_id);
  let processed = 0;
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    const count = await sql.begin(async (tx) => {
      const rows = await tx<Array<{ article_id: string; tags: string[]; graph_entities: unknown }>>`
        SELECT p.article_id, p.tags, a.output->'graphEntities' AS graph_entities
        FROM publications p LEFT JOIN analyses a ON a.id = p.analysis_id
        WHERE p.article_id = ANY(${batch}::text[]) FOR UPDATE OF p`;
      for (const row of rows) await syncEntityGraphForArticle(tx, row.article_id, row.tags, row.graph_entities);
      return rows.length;
    });
    processed += count;
  }
  return { processed };
}
