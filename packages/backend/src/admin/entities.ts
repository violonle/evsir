import { z } from "zod";
import { sql } from "../db.ts";
import { audit } from "./auth.ts";

const ENTITY_TYPES = ["company", "product", "technology", "person", "event"] as const;
const idSchema = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const reasonSchema = z.string().trim().min(1).max(1000);
const pageOf = (value?: number) => Math.max(1, Math.floor(value ?? 1));

function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const detail = result.error.issues.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`).join("; ");
  throw Object.assign(new Error(detail), { statusCode: 400 });
}

export async function listEntities(filters: { q?: string; type?: string; active?: string; page?: number }) {
  const page = pageOf(filters.page);
  const limit = 50;
  const term = filters.q?.trim() ? `%${filters.q.trim().replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;
  const type = (ENTITY_TYPES as readonly string[]).includes(filters.type ?? "") ? filters.type! : null;
  const active = filters.active === "true" ? true : filters.active === "false" ? false : null;
  const where = sql`
    (${term}::text IS NULL OR e.id ILIKE ${term} OR e.name ILIKE ${term} OR array_to_string(e.aliases, ' ') ILIKE ${term})
      AND (${type}::text IS NULL OR e.entity_type = ${type})
      AND (${active}::boolean IS NULL OR e.active = ${active})`;
  const [rows, count] = await Promise.all([
    sql<Array<{
      id: string; name: string; entity_type: string; description: string | null; aliases: string[]; active: boolean; created_at: Date; updated_at: Date;
      mention_count: number; relation_count: number; latest_at: Date | null;
    }>>`
      SELECT e.id, e.name, e.entity_type, e.description, e.aliases, e.active, e.created_at, e.updated_at,
        (SELECT count(*)::int FROM entity_mentions em WHERE em.entity_id = e.id) AS mention_count,
        ((SELECT count(*)::int FROM entity_relations er WHERE er.from_entity_id = e.id) +
         (SELECT count(*)::int FROM entity_relations er WHERE er.to_entity_id = e.id)) AS relation_count,
        (SELECT max(p.timeline_at) FROM entity_mentions em JOIN publications p ON p.article_id = em.article_id WHERE em.entity_id = e.id) AS latest_at
      FROM entities e WHERE ${where}
      ORDER BY e.active DESC, mention_count DESC, e.name, e.id LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    sql<Array<{ total: number }>>`SELECT count(*)::int AS total FROM entities e WHERE ${where}`,
  ]);
  return {
    page,
    limit,
    total: count[0]?.total ?? 0,
    entities: rows.map((entity) => ({
      id: entity.id,
      name: entity.name,
      type: entity.entity_type,
      description: entity.description,
      aliases: entity.aliases,
      active: entity.active,
      mentionCount: entity.mention_count,
      relationCount: entity.relation_count,
      latestAt: entity.latest_at?.toISOString() ?? null,
      createdAt: entity.created_at.toISOString(),
      updatedAt: entity.updated_at.toISOString(),
    })),
  };
}

const EntityInput = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(120),
  type: z.enum(ENTITY_TYPES),
  description: z.string().trim().max(1000).default(""),
  aliases: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  reason: reasonSchema,
}).strict();

export async function createEntity(input: unknown, actor: string) {
  const value = parseInput(EntityInput, input);
  const aliases = [...new Set(value.aliases.map((alias) => alias.trim()).filter((alias) => alias !== value.name))];
  const [duplicate] = await sql<Array<{ id: string }>>`
    SELECT id FROM entities WHERE id = ${value.id} OR (lower(name) = lower(${value.name}) AND entity_type = ${value.type})`;
  if (duplicate) throw Object.assign(new Error("实体 ID 或相同类型的名称已存在。"), { code: "conflict" });
  await sql`INSERT INTO entities (id, name, entity_type, description, aliases, active) VALUES (${value.id}, ${value.name}, ${value.type}, ${value.description || null}, ${aliases}, true)`;
  await audit(actor, "entity.create", `entity:${value.id}`, value.reason, null, { name: value.name, type: value.type, description: value.description || null, aliases, active: true });
  return { id: value.id };
}

const EntityPatch = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  type: z.enum(ENTITY_TYPES).optional(),
  description: z.string().trim().max(1000).optional(),
  aliases: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  active: z.boolean().optional(),
  reason: reasonSchema,
}).strict();

export async function updateEntity(id: string, input: unknown, actor: string) {
  const patch = parseInput(EntityPatch, input);
  return sql.begin(async (tx) => {
    const [before] = await tx<Array<{ name: string; entity_type: string; description: string | null; aliases: string[]; active: boolean }>>`
      SELECT name, entity_type, description, aliases, active FROM entities WHERE id = ${id} FOR UPDATE`;
    if (!before) return null;
    const next = {
      name: patch.name ?? before.name,
      type: patch.type ?? before.entity_type,
      description: patch.description ?? before.description,
      aliases: patch.aliases ? [...new Set(patch.aliases.map((alias) => alias.trim()).filter((alias) => alias !== (patch.name ?? before.name)))] : before.aliases,
      active: patch.active ?? before.active,
    };
    const [duplicate] = await tx<Array<{ id: string }>>`
      SELECT id FROM entities WHERE id <> ${id} AND lower(name) = lower(${next.name}) AND entity_type = ${next.type}`;
    if (duplicate) throw Object.assign(new Error("相同类型的实体名称已存在。"), { code: "conflict" });
    await tx`UPDATE entities SET name = ${next.name}, entity_type = ${next.type}, description = ${next.description}, aliases = ${next.aliases}, active = ${next.active}, updated_at = now() WHERE id = ${id}`;
    await audit(actor, "entity.update", `entity:${id}`, patch.reason, before, next);
    return { id, ...next };
  });
}
