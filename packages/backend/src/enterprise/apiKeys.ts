import { createHash, randomBytes } from "crypto";
import { sql } from "../db.ts";

export type ApiKeyOwnerKind = "reader" | "organization";

export interface ApiKeyRecord {
  id: number;
  ownerKind: ApiKeyOwnerKind;
  ownerId: number;
  name: string;
  keyPrefix: string;
  scopes: string[];
  rateLimit: number;
  expiresAt: Date | null;
  createdAt: Date;
}

function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

type KeyRow = {
  id: number;
  owner_kind: ApiKeyOwnerKind;
  owner_id: number;
  name: string;
  key_prefix: string;
  scopes: string[];
  rate_limit: number;
  expires_at: Date | null;
  created_at: Date;
};

function keyFromRow(r: KeyRow): ApiKeyRecord {
  return {
    id: r.id,
    ownerKind: r.owner_kind,
    ownerId: r.owner_id,
    name: r.name,
    keyPrefix: r.key_prefix,
    scopes: r.scopes,
    rateLimit: r.rate_limit,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
  };
}

/**
 * 创建 API Key。明文 key 只返回一次，调用方必须立即展示给用户。
 * key 格式：evk_<32 hex>
 */
export async function createApiKey(input: {
  ownerKind: ApiKeyOwnerKind;
  ownerId: number;
  name: string;
  scopes?: string[];
  rateLimit?: number;
  expiresAt?: Date | null;
}): Promise<{ record: ApiKeyRecord; plaintext: string }> {
  const plaintext = `evk_${randomBytes(16).toString("hex")}`;
  const prefix = plaintext.slice(0, 12);
  const [row] = await sql<KeyRow[]>`
    INSERT INTO api_keys (owner_kind, owner_id, name, key_prefix, key_hash, scopes, rate_limit, expires_at)
    VALUES (${input.ownerKind}, ${input.ownerId}, ${input.name}, ${prefix},
            ${sha256(plaintext)}, ${input.scopes ?? []}::text[], ${input.rateLimit ?? 60},
            ${input.expiresAt ?? null})
    RETURNING id, owner_kind, owner_id, name, key_prefix, scopes, rate_limit, expires_at, created_at`;
  return { record: keyFromRow(row), plaintext };
}

export async function verifyApiKey(plaintext: string): Promise<ApiKeyRecord | null> {
  const [row] = await sql<KeyRow[]>`
    SELECT id, owner_kind, owner_id, name, key_prefix, scopes, rate_limit, expires_at, created_at
    FROM api_keys
    WHERE key_hash = ${sha256(plaintext)}
      AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at > now())`;
  if (!row) return null;
  await sql`UPDATE api_keys SET last_used_at = now() WHERE id = ${row.id}`;
  return keyFromRow(row);
}

export async function revokeApiKey(id: number): Promise<void> {
  await sql`UPDATE api_keys SET revoked_at = now() WHERE id = ${id}`;
}

export async function listApiKeys(ownerKind: ApiKeyOwnerKind, ownerId: number): Promise<ApiKeyRecord[]> {
  const rows = await sql<KeyRow[]>`
    SELECT id, owner_kind, owner_id, name, key_prefix, scopes, rate_limit, expires_at, created_at
    FROM api_keys
    WHERE owner_kind = ${ownerKind} AND owner_id = ${ownerId} AND revoked_at IS NULL
    ORDER BY created_at DESC`;
  return rows.map(keyFromRow);
}
