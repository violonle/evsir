import type { FastifyInstance, FastifyRequest } from "fastify";
import { isCategoryKey } from "@evsir/contracts/taxonomy";
import { createReaderSession, endReaderSession, hashReaderPassword, readerCookie, readerPrincipal, READER_SESSION_SECONDS, verifyReaderPassword } from "@evsir/backend/accounts/auth";
import { membershipPlanSettings } from "@evsir/backend/accounts/membership";
import { config } from "@evsir/backend/config";
import { sql } from "@evsir/backend/db";

const attempts = new Map<string, number[]>();
const WINDOW_MS = 15 * 60_000;

function secureCookie() { return config.siteUrl.startsWith("https://"); }

function sameOrigin(req: FastifyRequest): boolean {
  if (req.headers["sec-fetch-site"] === "cross-site") return false;
  const origin = req.headers.origin;
  if (!origin) return req.headers["sec-fetch-site"] === undefined || req.headers["sec-fetch-site"] === "same-origin" || req.headers["sec-fetch-site"] === "none";
  try { return new URL(origin).origin === new URL(`${req.protocol}://${req.headers.host}`).origin; }
  catch { return false; }
}

function limited(key: string, limit: number): boolean {
  const now = Date.now();
  if (attempts.size > 5000) attempts.clear();
  const recent = (attempts.get(key) ?? []).filter((at) => now - at < WINDOW_MS);
  recent.push(now);
  attempts.set(key, recent);
  return recent.length > limit;
}

function emailOf(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function bodyOf(req: FastifyRequest): Record<string, unknown> {
  return req.body && typeof req.body === "object" ? req.body as Record<string, unknown> : {};
}

function cleanText(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 80) : "";
}

export function registerReaderAuth(app: FastifyInstance) {
  app.post("/api/auth/register", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!sameOrigin(req)) return reply.code(403).send({ error: "请求来源无效" });
    const body = bodyOf(req);
    const email = emailOf(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !email.includes("@")) return reply.code(400).send({ error: "请输入有效邮箱" });
    if (password.length < 6) return reply.code(400).send({ error: "密码至少需要 6 个字符" });
    if (limited(`register:${req.ip}`, 10) || limited(`register-email:${email}`, 5)) {
      return reply.code(429).send({ error: "尝试次数过多，请稍后重试" });
    }

    const passwordHash = await hashReaderPassword(password);
    try {
      const [user] = await sql<{ id: number; email: string }[]>`
        INSERT INTO reader_users (email, password_hash) VALUES (${email}, ${passwordHash})
        RETURNING id, email`;
      const session = await createReaderSession(user!.id, user!.email, req.headers["user-agent"]);
      reply.header("Set-Cookie", readerCookie(session.token, READER_SESSION_SECONDS, secureCookie()));
      return { user: { id: String(user!.id), email: user!.email }, needsProfile: true };
    } catch (error) {
      if ((error as { code?: string }).code === "23505") return reply.code(409).send({ error: "该邮箱已注册，请直接登录" });
      throw error;
    }
  });

  app.post("/api/auth/login", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!sameOrigin(req)) return reply.code(403).send({ error: "请求来源无效" });
    const body = bodyOf(req);
    const email = emailOf(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) return reply.code(400).send({ error: "请输入邮箱和密码" });
    if (limited(`login:${req.ip}`, 10) || limited(`login-email:${email}`, 10)) {
      return reply.code(429).send({ error: "尝试次数过多，请稍后重试" });
    }

    const [user] = await sql<{ id: number; email: string; password_hash: string }[]>`
      SELECT id, email, password_hash FROM reader_users WHERE email = ${email}`;
    if (!user || !(await verifyReaderPassword(password, user.password_hash))) {
      return reply.code(401).send({ error: "邮箱或密码错误" });
    }
    await sql`UPDATE reader_users SET last_login_at = now() WHERE id = ${user.id}`;
    const session = await createReaderSession(user.id, user.email, req.headers["user-agent"]);
    reply.header("Set-Cookie", readerCookie(session.token, READER_SESSION_SECONDS, secureCookie()));
    return { user: { id: String(user.id), email: user.email } };
  });

  app.post("/api/auth/logout", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!sameOrigin(req)) return reply.code(403).send({ error: "请求来源无效" });
    await endReaderSession(req.headers.cookie);
    reply.header("Set-Cookie", readerCookie("", 0, secureCookie()));
    return { success: true };
  });

  app.get("/api/auth/me", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return { user: null };
    const interests = await sql<{ category: string }[]>`
      SELECT category FROM reader_interests WHERE reader_id = ${reader.id} ORDER BY category`;
    const planSettings = await membershipPlanSettings(reader.plan);
    return {
      user: {
        id: String(reader.id),
        email: reader.email,
        name: reader.displayName,
        chineseId: reader.chineseId,
        city: reader.city,
        industry: reader.industry,
        position: reader.position,
        plan: reader.plan,
        capabilities: {
          analystEnabled: planSettings.analystEnabled,
          watchlistLimit: planSettings.watchlistLimit,
        },
        interests: interests.map(({ category }) => ({ category, weight: 1, source: "explicit" })),
      },
      csrf: reader.csrf,
    };
  });

  app.patch("/api/auth/profile", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return reply.code(401).send({ error: "请先登录" });
    if (!sameOrigin(req)) return reply.code(403).send({ error: "请求来源无效" });
    const body = bodyOf(req);
    const chineseId = cleanText(body.chineseId);
    const city = cleanText(body.city);
    const industry = cleanText(body.industry);
    const position = cleanText(body.position);
    const input = Array.isArray(body.interests) ? body.interests : body.categories;
    const categories = Array.isArray(input) ? [...new Set(input.filter(isCategoryKey))] : [];
    await sql.begin(async (tx) => {
      await tx`
        UPDATE reader_users
        SET display_name = ${chineseId || null}, chinese_id = ${chineseId || null}, city = ${city || null},
            industry = ${industry || null}, position = ${position || null}, updated_at = now()
        WHERE id = ${reader.id}`;
      await tx`DELETE FROM reader_interests WHERE reader_id = ${reader.id}`;
      if (categories.length) {
        await tx`INSERT INTO reader_interests (reader_id, category)
          SELECT ${reader.id}, value FROM unnest(${categories}::text[]) AS value ON CONFLICT DO NOTHING`;
      }
    });
    return { success: true };
  });
}
