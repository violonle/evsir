// Backfills graphEntities (product, technology, person, event) for public eligible articles using structure_article model.
import { closeDb, sql } from "@evsir/backend/db";
import { loadAnalyzeInput } from "@evsir/backend/editorial/analyze";
import { loadEditorialVocabulary, CATEGORY_GUIDE, CATEGORY_TAGS } from "@evsir/backend/editorial/vocabulary";
import { CATEGORIES } from "@evsir/industry/taxonomy";
import { modelFor } from "@evsir/backend/editorial/models";
import { chatJson } from "@evsir/backend/providers/llm";
import { PROMPT_VERSIONS } from "@evsir/backend/editorial/analyze";
import { promptText } from "@evsir/backend/editorial/prompts";
import { buildMaterial } from "@evsir/backend/editorial/input";
import { normalizeGraphEntities, syncEntityGraphForArticle, graphEntityId } from "@evsir/backend/intelligence/entities";
import { rebuildEntityGraphIndex } from "@evsir/backend/intelligence/entities";
import { z } from "zod";

const ZH_COUNT = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];

function structureSystem(vocabulary: any) {
  return promptText("structure", {
    categoryCount: ZH_COUNT[CATEGORIES.length] ?? String(CATEGORIES.length),
    categoryGuide: CATEGORY_GUIDE,
    categoryTags: CATEGORY_TAGS.join("、"),
    topicTags: vocabulary.topicTags.join("、"),
    entityTags: vocabulary.entityTags.join("、"),
    entities: Object.entries(vocabulary.entities).map(([id, entity]: [string, any]) => `${id}（${entity.aliases.slice(0, 3).join("/")}）`).join("，"),
  });
}

const StructureSchema = z.object({
  category: z.string().nullable().catch(null),
  tags: z.array(z.string()).catch([]),
  subjects: z.array(z.string()).catch([]),
  graphEntities: z.array(z.object({
    name: z.string(),
    type: z.string(),
  })).catch([]),
  fact: z.any(),
});

const rows = await sql<Array<{ article_id: string; title: string; analysis_id: number; tags: string[] }>>`
  SELECT p.article_id, p.title, p.analysis_id, p.tags
  FROM publications p
  JOIN analyses a ON a.id = p.analysis_id
  WHERE p.visibility = 'public' AND p.eligible
    AND (a.output->'graphEntities') IS NULL
  ORDER BY p.timeline_at DESC, p.article_id DESC
`;

console.log(`Found ${rows.length} public eligible articles needing graphEntities extraction.`);

const vocabulary = await loadEditorialVocabulary();
const model = await modelFor("structure");
console.log(`Using structure model: ${model}`);

let completed = 0;
let successCount = 0;
let failCount = 0;
const CONCURRENCY = 5;

async function processRow(row: { article_id: string; title: string; analysis_id: number; tags: string[] }) {
  try {
    const a = await loadAnalyzeInput(row.article_id);
    if (!a) {
      completed++;
      return;
    }

    const res = await chatJson({
      model,
      purpose: "structure_article",
      subject: `article:${a.id}@${a.revision}`,
      promptVersion: PROMPT_VERSIONS.structure,
      system: structureSystem(vocabulary),
      user: buildMaterial(a),
      schema: StructureSchema,
      temperature: 0.2,
      maxTokens: 1600,
      timeoutMs: 60_000,
    });

    const graphEntities = normalizeGraphEntities(res.data.graphEntities);
    const newTags = [...row.tags];
    for (const ge of graphEntities) {
      const tag = `entity:${graphEntityId(ge)}`;
      if (!newTags.includes(tag)) newTags.push(tag);
    }

    await sql.begin(async (tx) => {
      await tx`
        UPDATE analyses
        SET output = jsonb_set(
          COALESCE(output, '{}'::jsonb),
          '{graphEntities}',
          ${tx.json(graphEntities as any)}
        )
        WHERE id = ${row.analysis_id}
      `;

      await tx`
        UPDATE publications
        SET tags = ${newTags}
        WHERE article_id = ${row.article_id}
      `;

      await syncEntityGraphForArticle(tx, row.article_id, newTags, graphEntities);
    });

    successCount++;
    completed++;
    console.log(`[${completed}/${rows.length}] OK ${row.article_id} (${graphEntities.length} entities: ${graphEntities.map(e => e.name).join(", ") || "none"})`);
  } catch (err: any) {
    failCount++;
    completed++;
    console.log(`[${completed}/${rows.length}] FAILED ${row.article_id}: ${err.message}`);
  }
}

// Run in parallel with concurrency pool
let cursor = 0;
async function worker() {
  while (cursor < rows.length) {
    const idx = cursor++;
    const row = rows[idx];
    if (row) await processRow(row);
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

console.log(`Extraction complete: ${successCount} succeeded, ${failCount} failed.`);
console.log("Rebuilding entity graph index...");
const rebuildResult = await rebuildEntityGraphIndex(rows.length + 100);
console.log("Rebuild result:", rebuildResult);

await closeDb();
console.log("Done.");
