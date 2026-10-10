import { sql, type Db } from "../db.ts";

export const INDUSTRY_OPINIONS = ["利好", "利空", "炒作", "转折", "观望"] as const;
export type IndustryOpinionTag = typeof INDUSTRY_OPINIONS[number];
export type OpinionInteraction = "agree" | "insight" | "disagree";

const isOpinionTag = (value: string): value is IndustryOpinionTag => (INDUSTRY_OPINIONS as readonly string[]).includes(value);
const isInteraction = (value: string): value is OpinionInteraction => ["agree", "insight", "disagree"].includes(value);

async function adjustReactionCount(db: Db, opinionId: number, action: OpinionInteraction, delta: 1 | -1) {
  if (action === "agree") {
    if (delta === 1) await db`UPDATE article_opinions SET agree_count = agree_count + 1 WHERE id = ${opinionId}`;
    else await db`UPDATE article_opinions SET agree_count = greatest(0, agree_count - 1) WHERE id = ${opinionId}`;
  }
  if (action === "insight") {
    if (delta === 1) await db`UPDATE article_opinions SET insight_count = insight_count + 1 WHERE id = ${opinionId}`;
    else await db`UPDATE article_opinions SET insight_count = greatest(0, insight_count - 1) WHERE id = ${opinionId}`;
  }
}

async function opinionPageExists(articleId: string, db: Db = sql): Promise<boolean> {
  const [row] = await db<{ present: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM publications p JOIN sources s ON s.id = p.source_id
      WHERE p.article_id = ${articleId} AND p.visibility <> 'withdrawn' AND s.participation_mode = 'editorial'
    ) AS present`;
  return !!row?.present;
}

function trendOptionsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const options = [...new Set(value.filter((item): item is string => typeof item === "string").map((item) => item.trim().slice(0, 80)).filter(Boolean))].slice(0, 5);
  return options.length >= 2 ? options : [];
}

async function trendVoteState(articleId: string, userKey: string, db: Db = sql) {
  const [source] = await db<Array<{ fields: Record<string, unknown> | null }>>`
    SELECT e.fields FROM publications p JOIN sources s ON s.id = p.source_id
    LEFT JOIN editorial_overrides e ON e.article_id = p.article_id
    WHERE p.article_id = ${articleId} AND p.visibility = 'public' AND p.eligible AND s.participation_mode = 'editorial'
    LIMIT 1`;
  if (!source) return null;
  const options = trendOptionsOf(source.fields?.trendOptions);
  if (options.length === 0) return { options: [], userVote: null, canChange: true, total: 0 };
  const [votes, ownVote] = await Promise.all([
    db<Array<{ option: string; count: number }>>`
      SELECT option, count(*)::int AS count FROM article_trend_votes
      WHERE article_id = ${articleId} AND option = ANY(${options}::text[]) GROUP BY option`,
    db<Array<{ option: string; changed_count: number }>>`
      SELECT option, changed_count FROM article_trend_votes WHERE article_id = ${articleId} AND user_key = ${userKey}`,
  ]);
  const counts = new Map(votes.map((row) => [row.option, Number(row.count)]));
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const current = ownVote[0] && options.includes(ownVote[0].option) ? ownVote[0] : null;
  return {
    options: options.map((option, sortOrder) => {
      const voteCount = counts.get(option) ?? 0;
      return { id: option, title: option, voteCount, sortOrder, percentage: total ? Math.round((voteCount / total) * 100) : 0 };
    }),
    userVote: current?.option ?? null,
    canChange: !ownVote[0] || ownVote[0].changed_count < 3,
    total,
  };
}

export async function loadTrendVote(articleId: string, userKey: string) {
  return trendVoteState(articleId, userKey);
}

export async function castTrendVote(input: { articleId: string; userKey: string; option: string }) {
  const option = input.option.trim().slice(0, 80);
  if (!option) return { kind: "invalid_option" as const };
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${"article-trend-vote:" + input.articleId + ":" + input.userKey}))`;
    const state = await trendVoteState(input.articleId, input.userKey, tx);
    if (!state) return { kind: "not_found" as const };
    if (!state.options.some((candidate) => candidate.id === option)) return { kind: "invalid_option" as const };
    const [existing] = await tx<Array<{ option: string; changed_count: number }>>`
      SELECT option, changed_count FROM article_trend_votes
      WHERE article_id = ${input.articleId} AND user_key = ${input.userKey} FOR UPDATE`;
    if (existing?.option === option) return { kind: "ok" as const, state };
    if (existing && existing.changed_count >= 3) return { kind: "change_limit" as const };
    if (existing) {
      await tx`UPDATE article_trend_votes SET option = ${option}, changed_count = changed_count + 1, updated_at = now()
        WHERE article_id = ${input.articleId} AND user_key = ${input.userKey}`;
    } else {
      await tx`INSERT INTO article_trend_votes (article_id, user_key, option) VALUES (${input.articleId}, ${input.userKey}, ${option})`;
    }
    return { kind: "ok" as const, state: await trendVoteState(input.articleId, input.userKey, tx) };
  });
}

export async function listIndustryOpinions(articleId: string, userKey: string) {
  if (!(await opinionPageExists(articleId))) return null;
  const [count] = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM article_opinions WHERE article_id = ${articleId}`;
  const rows = await sql<Array<{
    id: number; user_key: string; user_label: string | null; industry_tag: IndustryOpinionTag; content: string;
    insight_count: number; agree_count: number; disagree_count: number; created_at: Date; user_interactions: string[];
  }>>`
    SELECT o.id, o.user_key, o.user_label, o.industry_tag, o.content, o.insight_count, o.agree_count,
           count(i.id) FILTER (WHERE i.action = 'disagree')::int AS disagree_count,
           o.created_at,
           coalesce(array_agg(i.action) FILTER (WHERE i.user_key = ${userKey}), ARRAY[]::text[]) AS user_interactions
    FROM article_opinions o
    LEFT JOIN article_opinion_interactions i ON i.opinion_id = o.id
    WHERE o.article_id = ${articleId}
    GROUP BY o.id
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 50`;
  return {
    count: Number(count?.count ?? 0),
    opinions: rows.map((row) => ({
      id: String(row.id),
      signalId: articleId,
      userKey: row.user_key.startsWith("anon-") ? "anon-public" : "reader-public",
      userLabel: row.user_label,
      industryTag: row.industry_tag,
      content: row.content,
      insightCount: row.insight_count,
      agreeCount: row.agree_count,
      disagreeCount: row.disagree_count,
      createdAt: row.created_at.toISOString(),
      userInteractions: row.user_interactions,
    })),
  };
}

export async function createIndustryOpinion(input: { articleId: string; userKey: string; userLabel: string; industryTag: string; content: string }) {
  if (!isOpinionTag(input.industryTag)) return { kind: "invalid_tag" as const };
  const content = input.content.trim().replace(/\s+/g, " ").slice(0, 200);
  if (!content) return { kind: "empty" as const };
  const result = await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${"article-opinion:" + input.userKey}))`;
    if (!(await opinionPageExists(input.articleId, tx))) return { kind: "not_found" as const };
    const [recent] = await tx<{ count: number }[]>`
      SELECT count(*)::int AS count FROM article_opinions
      WHERE user_key = ${input.userKey} AND created_at > now() - interval '15 minutes'`;
    if (Number(recent?.count ?? 0) >= 10) return { kind: "rate_limited" as const };
    const [row] = await tx<Array<{ id: number; created_at: Date }>>`
      INSERT INTO article_opinions (article_id, user_key, user_label, industry_tag, content)
      VALUES (${input.articleId}, ${input.userKey}, ${input.userLabel.slice(0, 80)}, ${input.industryTag}, ${content})
      RETURNING id, created_at`;
    return { kind: "created" as const, id: String(row!.id), createdAt: row!.created_at.toISOString(), content, industryTag: input.industryTag, userKey: input.userKey, userLabel: input.userLabel.slice(0, 80) };
  });
  return result;
}

export async function toggleIndustryOpinionInteraction(input: { opinionId: number; userKey: string; action: string }) {
  const action = input.action;
  if (!isInteraction(action)) return { kind: "invalid_action" as const };
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${"opinion-interaction:" + input.opinionId + ":" + input.userKey}))`;
    const [opinion] = await tx<Array<{ id: number; article_id: string }>>`
      SELECT o.id, o.article_id FROM article_opinions o
      JOIN publications p ON p.article_id = o.article_id
      JOIN sources s ON s.id = p.source_id
      WHERE o.id = ${input.opinionId} AND p.visibility <> 'withdrawn' AND s.participation_mode = 'editorial'
      FOR UPDATE OF o`;
    if (!opinion) return { kind: "not_found" as const };
    const [existing] = await tx<Array<{ id: number; action: OpinionInteraction }>>`
      SELECT id, action FROM article_opinion_interactions
      WHERE opinion_id = ${input.opinionId} AND user_key = ${input.userKey}
      FOR UPDATE`;
    if (existing?.action === action) {
      await tx`DELETE FROM article_opinion_interactions WHERE id = ${existing.id}`;
      await adjustReactionCount(tx, input.opinionId, action, -1);
      return { kind: "toggled" as const, active: false };
    }

    if (existing) {
      await tx`DELETE FROM article_opinion_interactions WHERE id = ${existing.id}`;
      await adjustReactionCount(tx, input.opinionId, existing.action, -1);
    }
    await tx`INSERT INTO article_opinion_interactions (opinion_id, user_key, action) VALUES (${input.opinionId}, ${input.userKey}, ${action})`;
    await adjustReactionCount(tx, input.opinionId, action, 1);
    return { kind: "toggled" as const, active: true };
  });
}
