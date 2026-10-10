import { sql } from "../db.ts";

const pageOf = (value?: number) => Math.max(1, Math.floor(value ?? 1));
const searchOf = (value?: string) => value?.trim() ? `%${value.trim().replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;

function citationsCount(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return 0;
  return ["signals", "trends", "reports"].reduce((total, key) => {
    const items = (value as Record<string, unknown>)[key];
    return total + (Array.isArray(items) ? items.length : 0);
  }, 0);
}

export async function listAnalystQueries(filters: { q?: string; page?: number }) {
  const page = pageOf(filters.page);
  const limit = 50;
  const term = searchOf(filters.q);
  const where = sql`(${term}::text IS NULL OR q.query ILIKE ${term} OR q.answer ILIKE ${term} OR r.email ILIKE ${term} OR coalesce(r.display_name, '') ILIKE ${term})`;
  const [rows, count] = await Promise.all([
    sql<Array<{
      id: number; reader_id: number; email: string; display_name: string | null; plan: string;
      query: string; answer: string; citations: unknown; created_at: Date;
    }>>`
      SELECT q.id, q.reader_id, r.email, r.display_name,
        CASE WHEN EXISTS (
          SELECT 1 FROM reader_manual_memberships g WHERE g.reader_id = r.id AND g.revoked_at IS NULL
            AND g.starts_at <= now() AND (g.expires_at IS NULL OR g.expires_at > now())
        ) OR EXISTS (
          SELECT 1 FROM reader_subscriptions s WHERE s.reader_id = r.id AND s.status IN ('active', 'trialing', 'past_due')
            AND s.current_period_end IS NOT NULL AND s.current_period_end > now()
        ) THEN 'premium' ELSE 'free' END AS plan,
        q.query, q.answer, q.citations, q.created_at
      FROM reader_analyst_queries q JOIN reader_users r ON r.id = q.reader_id
      WHERE ${where}
      ORDER BY q.created_at DESC, q.id DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    sql<Array<{ total: number }>>`
      SELECT count(*)::int AS total FROM reader_analyst_queries q JOIN reader_users r ON r.id = q.reader_id
      WHERE ${where}`,
  ]);
  return {
    page,
    limit,
    total: count[0]?.total ?? 0,
    queries: rows.map((row) => ({
      id: row.id,
      readerId: row.reader_id,
      email: row.email,
      displayName: row.display_name,
      plan: row.plan,
      query: row.query,
      answer: row.answer,
      citations: row.citations,
      citationCount: citationsCount(row.citations),
      createdAt: row.created_at.toISOString(),
    })),
  };
}
