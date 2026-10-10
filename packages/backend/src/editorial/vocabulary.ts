// The category IDs and topic-label output format are still defined by the automotive industry pack.
// Administrators manage active topic labels and graph entities in PostgreSQL; every analysis run
// reads this vocabulary once and uses that same snapshot for prompts, normalization, and identity guards.
import { CATEGORIES, CATEGORY_TAGS, TAG_SYNONYMS, TOPIC_TAGS } from "@evsir/industry/taxonomy";
import { sql, type Db } from "../db.ts";

export { CATEGORY_BY_ITEM_TYPE, CATEGORY_TAGS, ITEM_TYPES } from "@evsir/industry/taxonomy";

export interface IdentityLexiconEntry {
  id: string;
  name: string;
  aliases?: string[];
  patterns: RegExp[];
}

export interface EditorialVocabulary {
  categoryTags: readonly string[];
  topicTags: string[];
  entityTags: string[];
  allowedTags: Set<string>;
  aliases: Record<string, string>;
  entities: Record<string, { name: string; displayTag: string; aliases: string[] }>;
  identityLexicon: readonly IdentityLexiconEntry[];
}

type TagRow = { name: string; aliases: string[] };
type EntityRow = { id: string; name: string; aliases: string[] };

/** Add missing industry defaults once; existing admin edits remain authoritative on later seed runs. */
export async function seedEditorialTags(db: Db = sql): Promise<number> {
  let inserted = 0;
  const seed = async (kind: "category" | "topic", name: string, position: number) => {
    const aliases = Object.entries(TAG_SYNONYMS).filter(([, canonical]) => canonical === name).map(([alias]) => alias);
    const rows = await db`INSERT INTO editorial_tags (kind, name, aliases, active, position, created_by, updated_by)
      VALUES (${kind}, ${name}, ${aliases}, true, ${position}, 'system', 'system')
      ON CONFLICT (kind, name) DO NOTHING RETURNING id`;
    inserted += rows.length;
  };
  for (let i = 0; i < CATEGORY_TAGS.length; i += 1) await seed("category", CATEGORY_TAGS[i]!, i);
  let position = 0;
  for (const name of TOPIC_TAGS) {
    if ((CATEGORY_TAGS as readonly string[]).includes(name)) continue;
    await seed("topic", name, position++);
  }
  return inserted;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function identityPattern(alias: string): RegExp {
  const escaped = escapeRegExp(alias);
  const source = /^[\x00-\x7F]+$/.test(alias) ? `\\b${escaped}\\b` : escaped;
  return new RegExp(source, "i");
}

export async function loadEditorialVocabulary(): Promise<EditorialVocabulary> {
  const [tags, entities] = await Promise.all([
    sql<TagRow[]>`SELECT name, aliases FROM editorial_tags WHERE active ORDER BY kind, position, name`,
    sql<EntityRow[]>`SELECT id, name, aliases FROM entities WHERE active ORDER BY name, id`,
  ]);

  const aliases: Record<string, string> = {};
  const allowedTags = new Set<string>(CATEGORY_TAGS);
  const topicTags: string[] = [];
  for (const tag of tags) {
    const name = tag.name.trim();
    if (!name) continue;
    allowedTags.add(name);
    if (!(CATEGORY_TAGS as readonly string[]).includes(name)) topicTags.push(name);
    aliases[name.toLocaleLowerCase()] = name;
    for (const alias of tag.aliases) {
      const key = alias.trim().toLocaleLowerCase();
      if (key) aliases[key] = name;
    }
  }

  const entityMap: EditorialVocabulary["entities"] = {};
  const identityLexicon = entities.map((entity) => {
    const name = entity.name.trim();
    const entityAliases = [...new Set([name, ...entity.aliases.map((alias) => alias.trim()).filter(Boolean)])];
    entityMap[entity.id] = { name, displayTag: name, aliases: entityAliases };
    allowedTags.add(name);
    aliases[name.toLocaleLowerCase()] = name;
    for (const alias of entityAliases) {
      const key = alias.toLocaleLowerCase();
      aliases[key] = name;
      allowedTags.add(name);
    }
    return { id: entity.id, name, aliases: entityAliases, patterns: entityAliases.map(identityPattern) };
  });

  return {
    categoryTags: CATEGORY_TAGS,
    topicTags,
    entityTags: entities.map((entity) => entity.name),
    allowedTags,
    aliases,
    entities: entityMap,
    identityLexicon,
  };
}

/** Keep only current catalogue tags; aliases resolve to their current canonical label. */
export function normalizeTags(
  value: unknown,
  vocabulary: EditorialVocabulary,
  options: { max?: number; fallbackCategory?: string } = {},
): string[] {
  const max = options.max ?? 6;
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,，]/g) : [];
  const tags: string[] = [];
  for (const item of raw) {
    const input = String(item ?? "").trim().replace(/^#/, "");
    if (!input) continue;
    const canonical = vocabulary.aliases[input.toLocaleLowerCase()] ?? input;
    if (vocabulary.allowedTags.has(canonical) && !tags.includes(canonical)) tags.push(canonical);
  }
  const category = tags.find((tag) => (vocabulary.categoryTags as readonly string[]).includes(tag))
    ?? options.fallbackCategory
    ?? vocabulary.categoryTags[vocabulary.categoryTags.length - 1]
    ?? "其他";
  return [category, ...tags.filter((tag) => tag !== category)].slice(0, max);
}

/** The category guide is part of the stable taxonomy contract, not admin-editable tag data. */
export const CATEGORY_GUIDE = CATEGORIES.map((category) => `- ${category.key}（${category.label}）：${category.guide}`).join("\n");
