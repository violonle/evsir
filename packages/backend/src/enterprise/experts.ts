import { sql } from "../db.ts";
import type { ReaderPlan } from "../accounts/membership.ts";

export interface Expert {
  id: number;
  name: string;
  title: string | null;
  affiliation: string | null;
  bio: string | null;
  avatarUrl: string | null;
  expertiseTags: string[];
}

export interface ExpertArticle {
  id: number;
  expertId: number;
  expertName: string;
  title: string;
  summary: string | null;
  body: string | null;
  entityIds: string[];
  publishedAt: Date | null;
  tierRequired: ReaderPlan;
}

type ExpertRow = {
  id: number;
  name: string;
  title: string | null;
  affiliation: string | null;
  bio: string | null;
  avatar_url: string | null;
  expertise_tags: string[];
};

function expertFromRow(r: ExpertRow): Expert {
  return {
    id: r.id,
    name: r.name,
    title: r.title,
    affiliation: r.affiliation,
    bio: r.bio,
    avatarUrl: r.avatar_url,
    expertiseTags: r.expertise_tags,
  };
}

export async function createExpert(input: {
  name: string;
  title?: string | null;
  affiliation?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  expertiseTags?: string[];
}): Promise<Expert> {
  const [row] = await sql<ExpertRow[]>`
    INSERT INTO experts (name, title, affiliation, bio, avatar_url, expertise_tags)
    VALUES (${input.name}, ${input.title ?? null}, ${input.affiliation ?? null},
            ${input.bio ?? null}, ${input.avatarUrl ?? null}, ${input.expertiseTags ?? []}::text[])
    RETURNING *`;
  return expertFromRow(row);
}

export async function listExperts(activeOnly = true): Promise<Expert[]> {
  const rows = activeOnly
    ? await sql<ExpertRow[]>`SELECT * FROM experts WHERE status = 'active' ORDER BY name`
    : await sql<ExpertRow[]>`SELECT * FROM experts ORDER BY name`;
  return rows.map(expertFromRow);
}

export async function publishArticle(input: {
  expertId: number;
  title: string;
  summary?: string | null;
  body?: string | null;
  entityIds?: string[];
  tierRequired?: ReaderPlan;
}): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO expert_articles (expert_id, title, summary, body, entity_ids, tier_required, status, published_at)
    VALUES (${input.expertId}, ${input.title}, ${input.summary ?? null}, ${input.body ?? null},
            ${input.entityIds ?? []}::text[], ${input.tierRequired ?? "premium"}, 'published', now())
    RETURNING id`;
  return row.id;
}

type ArticleRow = {
  id: number;
  expert_id: number;
  expert_name: string;
  title: string;
  summary: string | null;
  body: string | null;
  entity_ids: string[];
  published_at: Date | null;
  tier_required: ReaderPlan;
};

/** 按用户等级过滤已发布解读 */
export async function listPublishedArticles(opts: {
  plan: ReaderPlan;
  expertId?: number;
  limit?: number;
}): Promise<ExpertArticle[]> {
  const rank: Record<ReaderPlan, number> = { free: 0, premium: 1, diamond: 2 };
  const allowed: ReaderPlan[] = (Object.keys(rank) as ReaderPlan[]).filter((p) => rank[p] <= rank[opts.plan]);
  const rows = opts.expertId
    ? await sql<ArticleRow[]>`
        SELECT a.*, e.name AS expert_name FROM expert_articles a JOIN experts e ON e.id = a.expert_id
        WHERE a.status = 'published' AND a.tier_required = ANY(${allowed}) AND a.expert_id = ${opts.expertId}
        ORDER BY a.published_at DESC LIMIT ${opts.limit ?? 20}`
    : await sql<ArticleRow[]>`
        SELECT a.*, e.name AS expert_name FROM expert_articles a JOIN experts e ON e.id = a.expert_id
        WHERE a.status = 'published' AND a.tier_required = ANY(${allowed})
        ORDER BY a.published_at DESC LIMIT ${opts.limit ?? 20}`;
  return rows.map((r) => ({
    id: r.id,
    expertId: r.expert_id,
    expertName: r.expert_name,
    title: r.title,
    summary: r.summary,
    body: r.body,
    entityIds: r.entity_ids,
    publishedAt: r.published_at,
    tierRequired: r.tier_required,
  }));
}
