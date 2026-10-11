// B端独立账号体系：enterprise_users + enterprise_sessions（与 C 端 reader 完全隔离）
import { createHmac, randomBytes } from "node:crypto";
import { credential } from "../config.ts";
import { sql } from "../db.ts";
import { sha256 } from "../lib/ids.ts";
import { hashReaderPassword, verifyReaderPassword } from "../accounts/auth.ts";
import { effectiveEnterprisePlan } from "./tiers.ts";
import type { ReaderPlan } from "../accounts/membership.ts";

export const ENTERPRISE_SESSION_COOKIE = "evsir_enterprise_session";
const SESSION_SECONDS = 60 * 60 * 24 * 30; // 30 天

export interface EnterprisePrincipal {
  id: number;
  email: string;
  displayName: string | null;
  plan: ReaderPlan;
  csrf: string;
}

function sign(data: string): Buffer {
  const secret = credential("auth", "SESSION_SECRET") ?? "dev-enterprise-secret";
  return createHmac("sha256", secret).update(data).digest();
}

function base64url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function verifyToken(token: string): { userId: string; email: string; exp: number } | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts;
  try {
    const expected = sign(`${headerPart}.${payloadPart}`);
    const given = Buffer.from(signaturePart!, "base64url");
    if (expected.length !== given.length) return null;
    const payload = JSON.parse(Buffer.from(payloadPart!, "base64url").toString("utf8"));
    if (!payload.userId || !payload.email || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export async function createEnterpriseUser(email: string, password: string, displayName?: string) {
  const passwordHash = await hashReaderPassword(password);
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO enterprise_users (email, password_hash, display_name)
    VALUES (${email.toLowerCase()}, ${passwordHash}, ${displayName ?? null})
    RETURNING id`;
  return row.id;
}

export async function verifyEnterprisePassword(password: string, encoded: string): Promise<boolean> {
  return verifyReaderPassword(password, encoded);
}

export async function createEnterpriseSession(userId: number, email: string, userAgent?: string) {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(JSON.stringify({
    userId: String(userId), email, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
  }));
  const unsigned = `${header}.${payload}`;
  const token = `${unsigned}.${sign(unsigned).toString("base64url")}`;
  const csrf = randomBytes(24).toString("base64url");
  await sql`
    INSERT INTO enterprise_sessions (id_hash, user_id, csrf_token, expires_at, user_agent)
    VALUES (${sha256(token)}, ${userId}, ${csrf}, ${new Date(Date.now() + SESSION_SECONDS * 1000)}, ${userAgent?.slice(0, 300) ?? null})`;
  return { token, csrf };
}

export async function endEnterpriseSession(cookieHeader: string | undefined) {
  const token = parseCookies(cookieHeader)[ENTERPRISE_SESSION_COOKIE];
  if (token) await sql`DELETE FROM enterprise_sessions WHERE id_hash = ${sha256(token)}`;
}

export function enterpriseCookie(token: string, maxAge: number): string {
  const parts = [
    `${ENTERPRISE_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  return parts.join("; ");
}

/** 从 cookie 解析企业用户（含 effectivePlan：个人 plan 与企业授予取 max） */
export async function enterprisePrincipal(cookieHeader: string | undefined): Promise<EnterprisePrincipal | null> {
  const token = parseCookies(cookieHeader)[ENTERPRISE_SESSION_COOKIE];
  if (!token) return null;
  const claims = verifyToken(token);
  if (!claims || !/^\d+$/.test(claims.userId)) return null;
  const [row] = await sql<{ id: number; email: string; display_name: string | null; plan: ReaderPlan; csrf: string }[]>`
    SELECT u.id, u.email, u.display_name, u.plan, s.csrf_token AS csrf
    FROM enterprise_sessions s JOIN enterprise_users u ON u.id = s.user_id
    WHERE s.id_hash = ${sha256(token)} AND s.expires_at > now()
      AND u.id = ${Number(claims.userId)} AND u.email = ${claims.email}`;
  if (!row) return null;
  // 企业成员的最终权限 = max(个人plan, 企业授予)
  const plan = await effectiveEnterprisePlan(row.id, row.plan);
  return { id: row.id, email: row.email, displayName: row.display_name, plan, csrf: row.csrf };
}
