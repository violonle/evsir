import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDb, sql } from "@evsir/backend/db";
import { createReaderSession, READER_SESSION_COOKIE } from "@evsir/backend/accounts/auth";
import { buildApp } from "../apps/api/src/app.ts";
import { tag } from "./setup.ts";

process.env.USER_SESSION_SECRET = "test-reader-session-secret-0123456789";
const app = await buildApp();
const email = `paywall-${tag()}@example.com`;
let readerId: number | undefined;
after(async () => { await app.close(); if (readerId) await sql`DELETE FROM reader_users WHERE id = ${readerId}`; await closeDb(); });

test("public previews and premium report endpoints enforce reader entitlement", async () => {
  for (const url of ["/api/site/graph/network", "/api/site/trending", "/api/site/reports/daily", "/api/site/reports/daily/latest-page"]) {
    assert.equal((await app.inject({ method: "GET", url })).statusCode, 200, url);
  }
  const protectedUrls = ["/api/site/graph/entities/byd", "/api/site/trends", "/api/site/reports/weekly", "/api/site/reports/monthly", "/api/site/reports/weekly/latest-page", "/api/site/reports/monthly/latest-page", "/api/site/reports/weekly/navigation/2026-W01", "/api/site/reports/monthly/2026-01"];
  for (const url of protectedUrls) assert.equal((await app.inject({ method: "GET", url })).statusCode, 402, url);
  const [reader] = await sql<{ id: number }[]>`INSERT INTO reader_users (email, password_hash) VALUES (${email}, 'test') RETURNING id`;
  readerId = reader!.id;
  const session = await createReaderSession(readerId, email);
  const headers = { cookie: `${READER_SESSION_COOKIE}=${session.token}` };
  assert.equal((await app.inject({ method: "GET", url: "/api/site/reports/weekly", headers })).statusCode, 402);
  await sql`INSERT INTO reader_manual_memberships (reader_id, reason, created_by) VALUES (${readerId}, 'test', 'test')`;
  for (const url of ["/api/site/reports/weekly", "/api/site/reports/monthly", "/api/site/reports/weekly/latest-page", "/api/site/reports/monthly/latest-page", "/api/site/trends"]) {
    const result = await app.inject({ method: "GET", url, headers });
    assert.equal(result.statusCode, 200, url);
    if (url.includes("reports/")) assert.match(result.headers["cache-control"] ?? "", /private, no-store/);
  }
});
