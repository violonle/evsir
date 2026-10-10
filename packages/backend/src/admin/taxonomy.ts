import { z } from "zod";
import { CATEGORIES, CATEGORY_TAGS } from "@evsir/industry/taxonomy";
import { sql, type Db } from "../db.ts";
import { audit } from "./auth.ts";

const reasonSchema = z.string().trim().min(1).max(1000);
const pageOf = (value?: number) => Math.max(1, Math.floor(value ?? 1));

function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const detail = result.error.issues.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`).join("; ");
  throw Object.assign(new Error(detail), { statusCode: 400 });
}

export async function categoriesOverview() {
  const counts = await sql<Array<{ category: string | null; item_count: number; selected_count: number; eligible_count: number }>>`
    SELECT category, count(*)::int AS item_count,
      count(*) FILTER (WHERE selected)::int AS selected_count,
      count(*) FILTER (WHERE eligible)::int AS eligible_count
    FROM publications GROUP BY category`;
  const byCategory = new Map(counts.map((row) => [row.category, row]));
  return {
    editable: false,
    categories: CATEGORIES.map((category) => {
      const count = byCategory.get(category.key);
      return {
        key: category.key,
        label: category.label,
        section: category.section,
        guide: category.guide,
        itemCount: count?.item_count ?? 0,
        selectedCount: count?.selected_count ?? 0,
        eligibleCount: count?.eligible_count ?? 0,
      };
    }),
  };
}

export async function listEditorialTags(filters: { q?: string; active?: string; page?: number }) {
  const page = pageOf(filters.page);
  const limit = 50;
  const q = filters.q?.trim() ? `%${filters.q.trim().replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;
  const active = filters.active === "true" ? true : filters.active === "false" ? false : null;
  const where = sql`
    t.kind = 'topic' AND (${q}::text IS NULL OR t.name ILIKE ${q} OR array_to_string(t.aliases, ' ') ILIKE ${q})
      AND (${active}::boolean IS NULL OR t.active = ${active})`;
  const [rows, count] = await Promise.all([
    sql<Array<{ id: number; name: string; aliases: string[]; active: boolean; position: number; created_at: Date; updated_at: Date; usage_count: number }>>`
      SELECT t.id, t.name, t.aliases, t.active, t.position, t.created_at, t.updated_at,
        (SELECT count(DISTINCT p.article_id)::int FROM publications p
          WHERE EXISTS (SELECT 1 FROM unnest(p.tags) AS tag(value) WHERE tag.value = t.name OR tag.value = ANY(t.aliases))) AS usage_count
      FROM editorial_tags t WHERE ${where}
      ORDER BY t.active DESC, t.position, t.name LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    sql<Array<{ total: number }>>`SELECT count(*)::int AS total FROM editorial_tags t WHERE ${where}`,
  ]);
  return {
    page,
    limit,
    total: count[0]?.total ?? 0,
    tags: rows.map((tag) => ({
      id: tag.id,
      name: tag.name,
      aliases: tag.aliases,
      active: tag.active,
      position: tag.position,
      usageCount: tag.usage_count,
      createdAt: tag.created_at.toISOString(),
      updatedAt: tag.updated_at.toISOString(),
    })),
  };
}

const TagInput = z.object({
  name: z.string().trim().min(1).max(60),
  aliases: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  active: z.boolean().default(true),
  position: z.number().int().min(0).max(100_000).default(1000),
  reason: reasonSchema,
}).strict();

export async function createEditorialTag(input: unknown, actor: string) {
  const value = parseInput(TagInput, input);
  if ((CATEGORY_TAGS as readonly string[]).includes(value.name)) throw Object.assign(new Error("分类标签由行业分类配置维护，不能重复添加为主题标签。"), { code: "conflict" });
  const aliases = [...new Set(value.aliases.map((alias) => alias.trim()).filter(Boolean))];
  await ensureTagTermsAvailable(sql, value.name, aliases);
  const [tag] = await sql<Array<{ id: number }>>`
    INSERT INTO editorial_tags (kind, name, aliases, active, position, created_by, updated_by)
    VALUES ('topic', ${value.name}, ${aliases}, ${value.active}, ${value.position}, ${actor}, ${actor}) RETURNING id`;
  await audit(actor, "taxonomy.tag.create", `editorial-tag:${tag!.id}`, value.reason, null,
    { name: value.name, aliases, active: value.active, position: value.position });
  return { id: tag!.id };
}

const TagPatch = TagInput.omit({ reason: true }).partial().extend({ reason: reasonSchema }).strict();

async function ensureTagTermsAvailable(db: Db, name: string, aliases: string[], excludeId?: number) {
  const rows = await db<Array<{ id: number; name: string; aliases: string[] }>>`
    SELECT id, name, aliases FROM editorial_tags WHERE active
      AND (${excludeId ?? null}::bigint IS NULL OR id <> ${excludeId ?? null})`;
  const candidateTerms = new Set([name, ...aliases].map((term) => term.trim().toLowerCase()).filter(Boolean));
  const collision = rows.find((row) => [row.name, ...row.aliases].some((term) => candidateTerms.has(term.trim().toLowerCase())));
  if (collision) throw Object.assign(new Error(`标签名称或同义词已被“${collision.name}”使用。`), { code: "conflict" });
}

export async function updateEditorialTag(id: number, input: unknown, actor: string) {
  const patch = parseInput(TagPatch, input);
  return sql.begin(async (tx) => {
    const [before] = await tx<Array<{ name: string; aliases: string[]; active: boolean; position: number }>>`
      SELECT name, aliases, active, position FROM editorial_tags WHERE id = ${id} AND kind = 'topic' FOR UPDATE`;
    if (!before) return null;
    const next = {
      name: patch.name ?? before.name,
      aliases: patch.aliases ? [...new Set(patch.aliases.map((alias) => alias.trim()).filter(Boolean))] : before.aliases,
      active: patch.active ?? before.active,
      position: patch.position ?? before.position,
    };
    if ((CATEGORY_TAGS as readonly string[]).includes(next.name)) throw Object.assign(new Error("分类标签由行业分类配置维护，不能改为主题标签。"), { code: "conflict" });
    if (next.name !== before.name && !next.aliases.includes(before.name)) next.aliases.push(before.name);
    await ensureTagTermsAvailable(tx, next.name, next.aliases, id);

    await tx`UPDATE editorial_tags SET name = ${next.name}, aliases = ${next.aliases}, active = ${next.active},
      position = ${next.position}, updated_by = ${actor}, updated_at = now() WHERE id = ${id}`;
    await audit(actor, "taxonomy.tag.update", `editorial-tag:${id}`, patch.reason,
      before, next);
    return { id };
  });
}
