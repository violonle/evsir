import { sql } from "../db.ts";

export type OrgRole = "owner" | "admin" | "member" | "viewer";
export type DataTier = "free" | "premium" | "diamond";

export interface Organization {
  id: number;
  name: string;
  industry: string | null;
  contactName: string | null;
  contactEmail: string | null;
  seatLimit: number;
  status: "active" | "suspended";
  createdAt: Date;
}

export interface OrganizationMember {
  orgId: number;
  readerId: number;
  branchId: number | null;
  role: OrgRole;
  dataTier: DataTier;
  joinedAt: Date | null;
}

const ROLE_RANK: Record<OrgRole, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };

export function roleAtLeast(role: OrgRole, min: OrgRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[min];
}

type OrgRow = {
  id: number;
  name: string;
  industry: string | null;
  contact_name: string | null;
  contact_email: string | null;
  seat_limit: number;
  status: "active" | "suspended";
  created_at: Date;
};

function orgFromRow(r: OrgRow): Organization {
  return {
    id: r.id,
    name: r.name,
    industry: r.industry,
    contactName: r.contact_name,
    contactEmail: r.contact_email,
    seatLimit: r.seat_limit,
    status: r.status,
    createdAt: r.created_at,
  };
}

export async function createOrganization(input: {
  name: string;
  industry?: string;
  contactName?: string;
  contactEmail?: string;
  seatLimit?: number;
}): Promise<Organization> {
  const [row] = await sql<OrgRow[]>`
    INSERT INTO organizations (name, industry, contact_name, contact_email, seat_limit)
    VALUES (${input.name}, ${input.industry ?? null}, ${input.contactName ?? null},
            ${input.contactEmail ?? null}, ${input.seatLimit ?? 5})
    RETURNING *`;
  return orgFromRow(row);
}

export async function getOrganization(orgId: number): Promise<Organization | null> {
  const [row] = await sql<OrgRow[]>`SELECT * FROM organizations WHERE id = ${orgId}`;
  return row ? orgFromRow(row) : null;
}

export async function seatUsage(orgId: number): Promise<{ used: number; limit: number }> {
  const [u] = await sql<{ used: number }[]>`
    SELECT COUNT(*)::int AS used FROM organization_members WHERE org_id = ${orgId}`;
  const [o] = await sql<{ seat_limit: number }[]>`
    SELECT seat_limit FROM organizations WHERE id = ${orgId}`;
  return { used: u.used, limit: o.seat_limit };
}

export class SeatLimitError extends Error {
  constructor() {
    super("Seat limit reached");
    this.name = "SeatLimitError";
  }
}

export async function addMember(input: {
  orgId: number;
  readerId: number;
  role?: OrgRole;
  branchId?: number | null;
  dataTier?: DataTier;
}): Promise<void> {
  const { used, limit } = await seatUsage(input.orgId);
  const existing = await sql<{ reader_id: number }[]>`
    SELECT reader_id FROM organization_members
    WHERE org_id = ${input.orgId} AND reader_id = ${input.readerId}`;
  if (existing.length === 0 && used >= limit) throw new SeatLimitError();
  await sql`
    INSERT INTO organization_members (org_id, reader_id, branch_id, role, data_tier, joined_at)
    VALUES (${input.orgId}, ${input.readerId}, ${input.branchId ?? null},
            ${input.role ?? "member"}, ${input.dataTier ?? "premium"}, now())
    ON CONFLICT (org_id, reader_id) DO UPDATE
      SET branch_id = EXCLUDED.branch_id, role = EXCLUDED.role, data_tier = EXCLUDED.data_tier`;
}

export async function setMemberRole(orgId: number, readerId: number, role: OrgRole): Promise<void> {
  await sql`UPDATE organization_members SET role = ${role}
            WHERE org_id = ${orgId} AND reader_id = ${readerId}`;
}

/** 企业管理员设置成员的数据权限等级（默认 premium） */
export async function setMemberDataTier(orgId: number, readerId: number, tier: DataTier): Promise<void> {
  await sql`UPDATE organization_members SET data_tier = ${tier}
            WHERE org_id = ${orgId} AND reader_id = ${readerId}`;
}

export async function removeMember(orgId: number, readerId: number): Promise<void> {
  await sql`DELETE FROM organization_members WHERE org_id = ${orgId} AND reader_id = ${readerId}`;
}

export async function addBranch(orgId: number, name: string): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO organization_branches (org_id, name) VALUES (${orgId}, ${name}) RETURNING id`;
  return row.id;
}

export async function memberOrganizations(readerId: number): Promise<OrganizationMember[]> {
  const rows = await sql<
    { org_id: number; reader_id: number; branch_id: number | null; role: OrgRole; data_tier: DataTier; joined_at: Date | null }[]
  >`SELECT org_id, reader_id, branch_id, role, data_tier, joined_at
     FROM organization_members WHERE reader_id = ${readerId}`;
  return rows.map((r) => ({
    orgId: r.org_id,
    readerId: r.reader_id,
    branchId: r.branch_id,
    role: r.role,
    dataTier: r.data_tier,
    joinedAt: r.joined_at,
  }));
}

export async function setSeatLimit(orgId: number, limit: number): Promise<void> {
  await sql`UPDATE organizations SET seat_limit = ${limit}, updated_at = now() WHERE id = ${orgId}`;
}
