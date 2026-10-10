import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { credential } from "../config.ts";
import { sql } from "../db.ts";
import { sha256 } from "../lib/ids.ts";
import { readerPlan, type ReaderPlan } from "./membership.ts";

export const READER_SESSION_COOKIE = "evsir_user_session";
export const READER_SESSION_SECONDS = 30 * 24 * 60 * 60;
const PASSWORD_BYTES = 64;

type ReaderToken = { userId: string; email: string; exp: number };

export interface ReaderPrincipal {
  id: number;
  email: string;
  displayName: string | null;
  chineseId: string | null;
  city: string | null;
  industry: string | null;
  position: string | null;
  plan: ReaderPlan;
  csrf: string;
}

function sessionSecret(): string {
  const value = credential("auth", "USER_SESSION_SECRET");
  if (!value || value.length < 32) throw new Error("USER_SESSION_SECRET must be configured with at least 32 characters");
  return value;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
    catch { /* Ignore malformed cookie values. */ }
  }
  return out;
}

function base64url(value: string) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function sign(value: string): Buffer {
  return createHmac("sha256", sessionSecret()).update(value).digest();
}

async function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, PASSWORD_BYTES, { N: 16_384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}

/** EVSir password format: scrypt:<random hex salt>:<64-byte hex digest>. */
export async function hashReaderPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const digest = await derive(password, salt);
  return `scrypt:${salt}:${digest.toString("hex")}`;
}

export async function verifyReaderPassword(password: string, encoded?: string | null): Promise<boolean> {
  if (!encoded?.startsWith("scrypt:")) return false;
  const [, salt, digestHex, ...extra] = encoded.split(":");
  if (!salt || !digestHex || extra.length) return false;
  try {
    const expected = Buffer.from(digestHex, "hex");
    if (expected.length !== PASSWORD_BYTES || !/^[a-f\d]{32}$/i.test(salt)) return false;
    const actual = await derive(password, salt);
    return timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function verifyToken(token: string): ReaderToken | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts;
  try {
    const header = JSON.parse(Buffer.from(headerPart!, "base64url").toString("utf8")) as { alg?: string; typ?: string };
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;
    const expected = sign(`${headerPart}.${payloadPart}`);
    const given = Buffer.from(signaturePart!, "base64url");
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const payload = JSON.parse(Buffer.from(payloadPart!, "base64url").toString("utf8")) as ReaderToken;
    if (!payload.userId || !payload.email || !Number.isSafeInteger(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Signed EVSir-compatible JWT plus a database row for logout/revocation and the write CSRF token. */
export async function createReaderSession(readerId: number, email: string, userAgent?: string) {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(JSON.stringify({ userId: String(readerId), email, exp: Math.floor(Date.now() / 1000) + READER_SESSION_SECONDS } satisfies ReaderToken));
  const unsigned = `${header}.${payload}`;
  const token = `${unsigned}.${sign(unsigned).toString("base64url")}`;
  const csrf = randomBytes(24).toString("base64url");
  await sql`
    INSERT INTO reader_sessions (id_hash, reader_id, csrf_token, expires_at, user_agent)
    VALUES (${sha256(token)}, ${readerId}, ${csrf}, ${new Date(Date.now() + READER_SESSION_SECONDS * 1000)}, ${userAgent?.slice(0, 300) ?? null})`;
  return { token, csrf };
}

export async function readerPrincipal(cookieHeader: string | undefined): Promise<ReaderPrincipal | null> {
  const token = parseCookies(cookieHeader)[READER_SESSION_COOKIE];
  if (!token) return null;
  const claims = verifyToken(token);
  if (!claims || !/^\d+$/.test(claims.userId)) return null;
  const [row] = await sql<Omit<ReaderPrincipal, "plan">[]>`
    SELECT u.id, u.email, u.display_name AS "displayName", u.chinese_id AS "chineseId", u.city, u.industry, u.position, s.csrf_token AS csrf
    FROM reader_sessions s JOIN reader_users u ON u.id = s.reader_id
    WHERE s.id_hash = ${sha256(token)} AND s.expires_at > now()
      AND u.id = ${Number(claims.userId)} AND u.email = ${claims.email}`;
  return row ? { ...row, plan: await readerPlan(row.id) } : null;
}

export async function endReaderSession(cookieHeader: string | undefined) {
  const token = parseCookies(cookieHeader)[READER_SESSION_COOKIE];
  if (token) await sql`DELETE FROM reader_sessions WHERE id_hash = ${sha256(token)}`;
}

export function readerCookie(value: string, maxAge: number, secure: boolean): string {
  return `${READER_SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}
