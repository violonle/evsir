import { sql } from "../db.ts";

export type UpdateCycle = "realtime" | "daily" | "weekly";

export interface CustomPlan {
  id: number;
  readerId: number | null;
  orgId: number | null;
  title: string;
  keywords: string[];
  sources: string[];
  updateCycle: UpdateCycle;
  wishlist: string | null;
}

type Row = {
  id: number;
  reader_id: number | null;
  org_id: number | null;
  title: string;
  keywords: string[];
  sources: string[];
  update_cycle: UpdateCycle;
  wishlist: string | null;
};

function fromRow(r: Row): CustomPlan {
  return {
    id: r.id,
    readerId: r.reader_id,
    orgId: r.org_id,
    title: r.title,
    keywords: r.keywords,
    sources: r.sources,
    updateCycle: r.update_cycle,
    wishlist: r.wishlist,
  };
}

export async function createCustomPlan(input: {
  readerId?: number | null;
  orgId?: number | null;
  title: string;
  keywords: string[];
  sources?: string[];
  updateCycle?: UpdateCycle;
  wishlist?: string | null;
}): Promise<CustomPlan> {
  const [row] = await sql<Row[]>`
    INSERT INTO custom_plans (reader_id, org_id, title, keywords, sources, update_cycle, wishlist)
    VALUES (${input.readerId ?? null}, ${input.orgId ?? null}, ${input.title},
            ${input.keywords}::text[], ${input.sources ?? []}::text[],
            ${input.updateCycle ?? "daily"}, ${input.wishlist ?? null})
    RETURNING *`;
  return fromRow(row);
}

export async function listCustomPlans(readerId: number | null): Promise<CustomPlan[]> {
  const rows = readerId
    ? await sql<Row[]>`SELECT * FROM custom_plans WHERE reader_id = ${readerId} AND status = 'active' ORDER BY created_at DESC`
    : await sql<Row[]>`SELECT * FROM custom_plans WHERE status = 'active' ORDER BY created_at DESC LIMIT 20`;
  return rows.map(fromRow);
}

export async function getCustomPlan(id: number): Promise<CustomPlan | null> {
  const [row] = await sql<Row[]>`SELECT * FROM custom_plans WHERE id = ${id}`;
  return row ? fromRow(row) : null;
}

export async function archiveCustomPlan(id: number): Promise<void> {
  await sql`UPDATE custom_plans SET status = 'archived', updated_at = now() WHERE id = ${id}`;
}
