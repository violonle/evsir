// Seeds a fresh site from the industry pack: the topics (industry/topics.json, updated in place), the
// curated sources (industry/sources.json, only the ones not there yet, so admin edits are never undone) and,
// with the leaderboard on, its model directory (only models and names not there yet).
// Re-runnable: node --env-file=.env scripts/seed.ts (--topics-only or --tags-only for a focused dictionary seed)
import { readFileSync } from "node:fs";
import path from "node:path";
import { FEATURES } from "@evsir/industry/features";
import { REPO_ROOT } from "@evsir/backend/config";
import { closeDb, sql } from "@evsir/backend/db";
import { importModelDirectory } from "@evsir/backend/leaderboard/directory";
import { seedTopics } from "@evsir/backend/publication/topics";
import { indexEntityGraphBacklog, seedEntities } from "@evsir/backend/intelligence/entities";
import { seedEditorialTags } from "@evsir/backend/editorial/vocabulary";
import { assertSupportedConfig } from "@evsir/backend/sources/config-keys";

interface SeedSource {
  id: string;
  name: string;
  kind: "rss" | "web_list" | "json_list" | "x_search" | "mp_account" | "external";
  config: Record<string, unknown>;
  icon_url?: string | null;
  tier?: string;
  first_party?: boolean;
  owner_entity_id?: string | null;
  participation_mode?: string;
  interval_minutes?: number;
  tags?: string[];
  site_fulltext?: boolean;
  syndicate_fulltext?: boolean;
  enabled?: boolean;
}

if (process.argv.includes("--tags-only")) {
  console.log(`editorial tags: ${await seedEditorialTags()} added`);
  await closeDb();
  process.exit(0);
}

console.log(`topics: ${await seedTopics()}`);
if (process.argv.includes("--topics-only")) {
  await closeDb();
  process.exit(0);
}

console.log(`entities: ${await seedEntities()} canonical subjects`);
console.log(`editorial tags: ${await seedEditorialTags()} added`);
console.log(`entity graph: ${await indexEntityGraphBacklog()} existing articles indexed`);

const { sources } = JSON.parse(readFileSync(path.join(REPO_ROOT, "industry/sources.json"), "utf8")) as { sources: SeedSource[] };
let added = 0;
for (const s of sources) {
  const sourceConfig = { ...s.config };
  const feedUrl = sourceConfig.feedUrl;
  if (s.kind === "rss" && typeof feedUrl === "string" && new URL(feedUrl).hostname === "rsshub") {
    const sourceUrl = new URL(feedUrl);
    const base = (process.env.RSSHUB_URL || (process.env.NODE_ENV === "production" ? "http://rsshub:1200" : "http://localhost:1200")).replace(/\/+$/, "");
    sourceConfig.feedUrl = `${base}${sourceUrl.pathname}${sourceUrl.search}`;
  }
  assertSupportedConfig(s.kind, sourceConfig);
  const inserted = await sql`
    INSERT INTO sources (id, name, kind, config, icon_url, tier, first_party, owner_entity_id, participation_mode, interval_minutes, tags, site_fulltext, syndicate_fulltext, enabled, next_fetch_at)
    VALUES (${s.id}, ${s.name}, ${s.kind}, ${sql.json(sourceConfig as never)}, ${s.icon_url ?? null}, ${s.tier ?? "T2"}, ${s.first_party ?? false}, ${s.owner_entity_id ?? null},
            ${s.participation_mode ?? "editorial"}, ${s.interval_minutes ?? 60}, ${s.tags ?? []}, ${s.site_fulltext ?? false}, ${s.syndicate_fulltext ?? false},
            ${s.enabled ?? true}, now())
    ON CONFLICT (id) DO NOTHING RETURNING id`;
  added += inserted.length;
}
console.log(`sources: ${added} added, ${sources.length - added} already there`);
if (FEATURES.leaderboard) {
  const { models, aliases } = await importModelDirectory();
  console.log(`leaderboard directory: ${models} models, ${aliases} names added`);
}
await closeDb();
