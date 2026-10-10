import { z } from "zod";
import { sql } from "../db.ts";
import { decryptProviderSecret, encryptProviderSecret } from "../providers/model-vault.ts";
import { audit } from "./auth.ts";

const conflict = (message: string) => Object.assign(new Error(message), { code: "conflict" });
const reasonSchema = z.string().trim().min(1).max(1000);
const pageOf = (value?: number) => Math.max(1, Math.floor(value ?? 1));

function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const detail = result.error.issues.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`).join("; ");
  throw Object.assign(new Error(detail), { statusCode: 400 });
}

const planExpression = `(CASE WHEN
  EXISTS (SELECT 1 FROM reader_manual_memberships g WHERE g.reader_id = r.id AND g.revoked_at IS NULL AND g.starts_at <= now() AND (g.expires_at IS NULL OR g.expires_at > now()))
  OR EXISTS (SELECT 1 FROM reader_subscriptions s WHERE s.reader_id = r.id AND s.status IN ('active', 'trialing', 'past_due') AND s.current_period_end IS NOT NULL AND s.current_period_end > now())
  THEN 'premium' ELSE 'free' END)`;

export interface MemberFilters { q?: string; plan?: string; page?: number }

export async function listMembers(filters: MemberFilters) {
  const page = pageOf(filters.page);
  const limit = 50;
  const term = filters.q?.trim() ? `%${filters.q.trim()}%` : null;
  const plan = filters.plan === "free" || filters.plan === "premium" ? filters.plan : null;
  const [members, totals] = await Promise.all([
    sql<Array<{
      id: number; email: string; display_name: string | null; city: string | null; industry: string | null; position: string | null;
      created_at: Date; last_login_at: Date | null; plan: "free" | "premium"; bookmarks: number; watchlists: number;
      manual_grant_id: number | null; manual_expires_at: Date | null; subscription_status: string | null;
      subscription_period_end: Date | null; active_subscription_status: string | null; active_subscription_period_end: Date | null;
    }>>`
      SELECT r.id, r.email, r.display_name, r.city, r.industry, r.position, r.created_at, r.last_login_at,
        ${sql.unsafe(planExpression)} AS plan,
        ((SELECT count(*)::int FROM reader_bookmarks b WHERE b.reader_id = r.id) + (SELECT count(*)::int FROM reader_resource_bookmarks b WHERE b.reader_id = r.id)) AS bookmarks,
        (SELECT count(*)::int FROM reader_watchlist_items w WHERE w.reader_id = r.id) AS watchlists,
        (SELECT g.id FROM reader_manual_memberships g WHERE g.reader_id = r.id AND g.revoked_at IS NULL AND g.starts_at <= now() AND (g.expires_at IS NULL OR g.expires_at > now()) ORDER BY g.created_at DESC LIMIT 1) AS manual_grant_id,
        (SELECT g.expires_at FROM reader_manual_memberships g WHERE g.reader_id = r.id AND g.revoked_at IS NULL AND g.starts_at <= now() AND (g.expires_at IS NULL OR g.expires_at > now()) ORDER BY g.created_at DESC LIMIT 1) AS manual_expires_at,
        (SELECT s.status FROM reader_subscriptions s WHERE s.reader_id = r.id ORDER BY s.created_at DESC LIMIT 1) AS subscription_status,
        (SELECT s.current_period_end FROM reader_subscriptions s WHERE s.reader_id = r.id ORDER BY s.created_at DESC LIMIT 1) AS subscription_period_end,
        (SELECT s.status FROM reader_subscriptions s WHERE s.reader_id = r.id AND s.status IN ('active', 'trialing', 'past_due') AND s.current_period_end IS NOT NULL AND s.current_period_end > now() ORDER BY s.created_at DESC LIMIT 1) AS active_subscription_status,
        (SELECT s.current_period_end FROM reader_subscriptions s WHERE s.reader_id = r.id AND s.status IN ('active', 'trialing', 'past_due') AND s.current_period_end IS NOT NULL AND s.current_period_end > now() ORDER BY s.created_at DESC LIMIT 1) AS active_subscription_period_end
      FROM reader_users r
      WHERE (${term}::text IS NULL OR r.email ILIKE ${term} OR coalesce(r.display_name, '') ILIKE ${term})
        AND (${plan}::text IS NULL OR ${sql.unsafe(planExpression)} = ${plan})
      ORDER BY r.created_at DESC, r.id DESC
      LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    sql<Array<{ total: number; free: number; premium: number }>>`
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE ${sql.unsafe(planExpression)} = 'free')::int AS free,
        count(*) FILTER (WHERE ${sql.unsafe(planExpression)} = 'premium')::int AS premium
      FROM reader_users r
      WHERE (${term}::text IS NULL OR r.email ILIKE ${term} OR coalesce(r.display_name, '') ILIKE ${term})
        AND (${plan}::text IS NULL OR ${sql.unsafe(planExpression)} = ${plan})`,
  ]);
  return {
    page,
    limit,
    ...totals[0]!,
    members: members.map((member) => ({
      id: member.id,
      email: member.email,
      displayName: member.display_name,
      city: member.city,
      industry: member.industry,
      position: member.position,
      createdAt: member.created_at.toISOString(),
      lastLoginAt: member.last_login_at?.toISOString() ?? null,
      plan: member.plan,
      bookmarks: member.bookmarks,
      watchlists: member.watchlists,
      manualGrantId: member.manual_grant_id,
      manualExpiresAt: member.manual_expires_at?.toISOString() ?? null,
      subscriptionStatus: member.subscription_status,
      subscriptionPeriodEnd: member.subscription_period_end?.toISOString() ?? null,
      paddleActive: member.active_subscription_status !== null,
      activeSubscriptionStatus: member.active_subscription_status,
      activeSubscriptionPeriodEnd: member.active_subscription_period_end?.toISOString() ?? null,
    })),
  };
}

export async function listMemberSubscriptions(filters: { q?: string; status?: string; page?: number }) {
  const page = pageOf(filters.page);
  const limit = 50;
  const term = filters.q?.trim() ? `%${filters.q.trim()}%` : null;
  const status = filters.status && ["active", "trialing", "past_due", "paused", "canceled", "unpaid", "incomplete"].includes(filters.status) ? filters.status : null;
  const where = sql`
    (${term}::text IS NULL OR r.email ILIKE ${term} OR coalesce(r.display_name, '') ILIKE ${term})
    AND (${status}::text IS NULL OR s.status = ${status})`;
  const [subscriptions, count] = await Promise.all([
    sql<Array<{
      id: number; reader_id: number; email: string; display_name: string | null; plan: string; provider: string;
      provider_subscription_id: string; provider_price_id: string; billing_interval: string; status: string;
      current_period_start: Date | null; current_period_end: Date | null; cancel_at_period_end: boolean;
      canceled_at: Date | null; created_at: Date;
    }>>`
      SELECT s.id, s.reader_id, r.email, r.display_name, s.plan, s.provider, s.provider_subscription_id,
        s.provider_price_id, s.billing_interval, s.status, s.current_period_start, s.current_period_end,
        s.cancel_at_period_end, s.canceled_at, s.created_at
      FROM reader_subscriptions s JOIN reader_users r ON r.id = s.reader_id
      WHERE ${where}
      ORDER BY s.created_at DESC, s.id DESC
      LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    sql<Array<{ total: number }>>`
      SELECT count(*)::int AS total FROM reader_subscriptions s
      JOIN reader_users r ON r.id = s.reader_id WHERE ${where}`,
  ]);
  return {
    page,
    limit,
    total: count[0]?.total ?? 0,
    subscriptions: subscriptions.map((item) => ({
      id: item.id,
      readerId: item.reader_id,
      email: item.email,
      displayName: item.display_name,
      plan: item.plan,
      provider: item.provider,
      providerSubscriptionId: item.provider_subscription_id,
      providerPriceId: item.provider_price_id,
      billingInterval: item.billing_interval,
      status: item.status,
      currentPeriodStart: item.current_period_start?.toISOString() ?? null,
      currentPeriodEnd: item.current_period_end?.toISOString() ?? null,
      cancelAtPeriodEnd: item.cancel_at_period_end,
      canceledAt: item.canceled_at?.toISOString() ?? null,
      createdAt: item.created_at.toISOString(),
    })),
  };
}

const GrantInput = z.object({ reason: reasonSchema, expiresAt: z.string().datetime().nullable().optional() }).strict();

export async function grantManualMembership(id: number, input: unknown, actor: string) {
  const value = parseInput(GrantInput, input);
  const expiresAt = value.expiresAt ? new Date(value.expiresAt) : null;
  if (expiresAt && expiresAt.getTime() <= Date.now()) {
    throw Object.assign(new Error("会员到期时间必须在未来。"), { statusCode: 400 });
  }
  return sql.begin(async (tx) => {
    const [user] = await tx<Array<{ id: number; email: string }>>`SELECT id, email FROM reader_users WHERE id = ${id} FOR UPDATE`;
    if (!user) return null;
    const [active] = await tx<Array<{ id: number }>>`
      SELECT id FROM reader_manual_memberships WHERE reader_id = ${id} AND revoked_at IS NULL
        AND starts_at <= now() AND (expires_at IS NULL OR expires_at > now()) ORDER BY created_at DESC LIMIT 1 FOR UPDATE`;
    if (active) throw conflict("该会员已有生效中的手动权益，请先撤销后再重新授予");
    const [grant] = await tx<Array<{ id: number }>>`
      INSERT INTO reader_manual_memberships (reader_id, plan, reason, expires_at, created_by)
      VALUES (${id}, 'premium', ${value.reason}, ${expiresAt}, ${actor}) RETURNING id`;
    await audit(actor, "membership.grant", `reader:${id}`, value.reason, { plan: "free" }, { plan: "premium", source: "manual", expiresAt });
    return { id: grant!.id, readerId: id, plan: "premium" as const, expiresAt: expiresAt?.toISOString() ?? null };
  });
}

export async function revokeManualMembership(id: number, reason: string, actor: string) {
  const note = parseInput(reasonSchema, reason);
  return sql.begin(async (tx) => {
    const [user] = await tx<Array<{ id: number; email: string }>>`SELECT id, email FROM reader_users WHERE id = ${id} FOR UPDATE`;
    if (!user) return null;
    const [grant] = await tx<Array<{ id: number; expires_at: Date | null }>>`
      SELECT id, expires_at FROM reader_manual_memberships WHERE reader_id = ${id} AND revoked_at IS NULL
        AND starts_at <= now() AND (expires_at IS NULL OR expires_at > now()) ORDER BY created_at DESC LIMIT 1 FOR UPDATE`;
    if (!grant) return { revoked: false as const };
    await tx`UPDATE reader_manual_memberships SET revoked_at = now() WHERE id = ${grant.id}`;
    await audit(actor, "membership.revoke", `reader:${id}`, note, { plan: "premium", source: "manual", expiresAt: grant.expires_at }, { plan: "free" });
    return { revoked: true as const };
  });
}

export async function membershipPaymentOverview() {
  const [config] = await sql<Array<{
    enabled: boolean; paddle_environment: "sandbox" | "production"; paddle_api_key_hint: string | null;
    paddle_api_key_ciphertext: string | null; paddle_client_token_ciphertext: string | null; paddle_client_token_hint: string | null;
    paddle_webhook_secret_ciphertext: string | null; updated_at: Date;
  }>>`
    SELECT enabled, paddle_environment, paddle_api_key_hint, paddle_api_key_ciphertext,
      paddle_client_token_ciphertext, paddle_client_token_hint, paddle_webhook_secret_ciphertext, updated_at
    FROM membership_payment_config WHERE id = 1`;
  const prices = await sql<Array<{
    id: number; plan: string; billing_interval: string; provider_price_id: string; amount_minor: number;
    currency: string; active: boolean; updated_at: Date;
  }>>`SELECT id, plan, billing_interval, provider_price_id, amount_minor, currency, active, updated_at
    FROM membership_prices ORDER BY billing_interval, created_at`;
  return {
    config: {
      enabled: !!config?.enabled,
      environment: config?.paddle_environment ?? "sandbox",
      apiKeyMasked: config?.paddle_api_key_hint ? `••••${config.paddle_api_key_hint}` : null,
      clientTokenMasked: config?.paddle_client_token_ciphertext ? `••••${config.paddle_client_token_hint ?? "已配置"}` : null,
      apiKeyConfigured: !!config?.paddle_api_key_ciphertext,
      clientTokenConfigured: !!config?.paddle_client_token_ciphertext,
      webhookSecretConfigured: !!config?.paddle_webhook_secret_ciphertext,
      updatedAt: config?.updated_at?.toISOString() ?? null,
    },
    prices: prices.map((price) => ({
      id: price.id,
      plan: price.plan,
      billingInterval: price.billing_interval,
      providerPriceId: price.provider_price_id,
      amountMinor: price.amount_minor,
      currency: price.currency,
      active: price.active,
      updatedAt: price.updated_at.toISOString(),
    })),
  };
}

const PaymentConfigPatch = z.object({
  enabled: z.boolean(),
  paddleApiKey: z.string().trim().min(20).max(300).optional(),
  paddleClientToken: z.string().trim().min(12).max(300).optional(),
  webhookSecret: z.string().trim().min(16).max(500).optional(),
  clearApiKey: z.boolean().optional(),
  clearClientToken: z.boolean().optional(),
  clearWebhookSecret: z.boolean().optional(),
  reason: reasonSchema,
}).strict();

export async function updateMembershipPaymentConfig(input: unknown, actor: string) {
  const value = parseInput(PaymentConfigPatch, input);
  if (value.paddleApiKey && !/^pdl_(live|sdbx)_apikey_/.test(value.paddleApiKey)) {
    throw Object.assign(new Error("Paddle API Key 格式无效。"), { statusCode: 400 });
  }
  if (value.paddleClientToken && !/^(live|test)_[A-Za-z0-9]+$/.test(value.paddleClientToken)) {
    throw Object.assign(new Error("Paddle Client-side Token 格式无效。"), { statusCode: 400 });
  }
  const apiKey = value.clearApiKey ? null : value.paddleApiKey ? encryptProviderSecret(value.paddleApiKey, "paddle-api-key") : null;
  const clientToken = value.clearClientToken ? null : value.paddleClientToken ? encryptProviderSecret(value.paddleClientToken, "paddle-client-token") : null;
  const webhookSecret = value.clearWebhookSecret ? null : value.webhookSecret ? encryptProviderSecret(value.webhookSecret, "paddle-webhook-secret") : null;
  return sql.begin(async (tx) => {
    const [before] = await tx<Array<{
      enabled: boolean; paddle_environment: "sandbox" | "production"; paddle_api_key_ciphertext: string | null; paddle_api_key_iv: string | null;
      paddle_api_key_tag: string | null; paddle_api_key_hint: string | null; paddle_webhook_secret_ciphertext: string | null;
      paddle_client_token_ciphertext: string | null; paddle_client_token_iv: string | null; paddle_client_token_tag: string | null;
      paddle_client_token_hint: string | null; paddle_webhook_secret_iv: string | null; paddle_webhook_secret_tag: string | null;
    }>>`SELECT enabled, paddle_environment, paddle_api_key_ciphertext, paddle_api_key_iv, paddle_api_key_tag, paddle_api_key_hint,
      paddle_client_token_ciphertext, paddle_client_token_iv, paddle_client_token_tag, paddle_client_token_hint,
      paddle_webhook_secret_ciphertext, paddle_webhook_secret_iv, paddle_webhook_secret_tag
      FROM membership_payment_config WHERE id = 1 FOR UPDATE`;
    const nextApi = value.clearApiKey ? null : apiKey ?? (before?.paddle_api_key_ciphertext ? {
      ciphertext: before.paddle_api_key_ciphertext, iv: before.paddle_api_key_iv!, tag: before.paddle_api_key_tag!, hint: before.paddle_api_key_hint,
    } : null);
    const nextWebhook = value.clearWebhookSecret ? null : webhookSecret ?? (before?.paddle_webhook_secret_ciphertext ? {
      ciphertext: before.paddle_webhook_secret_ciphertext, iv: before.paddle_webhook_secret_iv!, tag: before.paddle_webhook_secret_tag!,
    } : null);
    const nextClientToken = value.clearClientToken ? null : clientToken ?? (before?.paddle_client_token_ciphertext ? {
      ciphertext: before.paddle_client_token_ciphertext,
      iv: before.paddle_client_token_iv!,
      tag: before.paddle_client_token_tag!,
      hint: before.paddle_client_token_hint,
    } : null);
    const environment = value.paddleApiKey?.startsWith("pdl_live_apikey_") ? "production" : value.paddleApiKey?.startsWith("pdl_sdbx_apikey_") ? "sandbox" : before?.paddle_environment ?? "sandbox";
    const expectedClientTokenPrefix = environment === "production" ? "live_" : "test_";
    const nextClientTokenValue = nextClientToken
      ? value.paddleClientToken ?? decryptProviderSecret(nextClientToken, "paddle-client-token")
      : null;
    if (nextClientTokenValue && !nextClientTokenValue.startsWith(expectedClientTokenPrefix)) {
      throw Object.assign(new Error("Paddle Client-side Token 与 API Key 的支付环境不匹配。"), { statusCode: 400 });
    }
    const [priceCount] = await tx<Array<{ count: number }>>`SELECT count(*)::int AS count FROM membership_prices WHERE active`;
    if (value.enabled && (!nextApi || !nextClientToken || !nextWebhook || !priceCount?.count)) {
      throw Object.assign(new Error("启用支付前请配置 Paddle API Key、Client-side Token、Webhook Secret 和至少一个有效价格。"), { statusCode: 400 });
    }
    await tx`
      INSERT INTO membership_payment_config (
        id, enabled, paddle_environment, paddle_api_key_ciphertext, paddle_api_key_iv, paddle_api_key_tag, paddle_api_key_hint,
        paddle_client_token_ciphertext, paddle_client_token_iv, paddle_client_token_tag, paddle_client_token_hint,
        paddle_webhook_secret_ciphertext, paddle_webhook_secret_iv, paddle_webhook_secret_tag, updated_by, updated_at
      ) VALUES (
        1, ${value.enabled}, ${environment}, ${nextApi?.ciphertext ?? null}, ${nextApi?.iv ?? null}, ${nextApi?.tag ?? null}, ${nextApi?.hint ?? null},
        ${nextClientToken?.ciphertext ?? null}, ${nextClientToken?.iv ?? null}, ${nextClientToken?.tag ?? null}, ${nextClientToken?.hint ?? null},
        ${nextWebhook?.ciphertext ?? null}, ${nextWebhook?.iv ?? null}, ${nextWebhook?.tag ?? null}, ${actor}, now()
      ) ON CONFLICT (id) DO UPDATE SET enabled = EXCLUDED.enabled,
        paddle_environment = EXCLUDED.paddle_environment,
        paddle_api_key_ciphertext = EXCLUDED.paddle_api_key_ciphertext, paddle_api_key_iv = EXCLUDED.paddle_api_key_iv,
        paddle_api_key_tag = EXCLUDED.paddle_api_key_tag, paddle_api_key_hint = EXCLUDED.paddle_api_key_hint,
        paddle_client_token_ciphertext = EXCLUDED.paddle_client_token_ciphertext,
        paddle_client_token_iv = EXCLUDED.paddle_client_token_iv,
        paddle_client_token_tag = EXCLUDED.paddle_client_token_tag,
        paddle_client_token_hint = EXCLUDED.paddle_client_token_hint,
        paddle_webhook_secret_ciphertext = EXCLUDED.paddle_webhook_secret_ciphertext,
        paddle_webhook_secret_iv = EXCLUDED.paddle_webhook_secret_iv,
        paddle_webhook_secret_tag = EXCLUDED.paddle_webhook_secret_tag,
        updated_by = EXCLUDED.updated_by, updated_at = now()`;
    await audit(actor, "membership.payment-config.update", "membership-payment-config", value.reason,
      { enabled: before?.enabled ?? false, environment: before?.paddle_environment ?? "sandbox", apiKeyConfigured: !!before?.paddle_api_key_ciphertext, clientTokenConfigured: !!before?.paddle_client_token_ciphertext, webhookConfigured: !!before?.paddle_webhook_secret_ciphertext },
      { enabled: value.enabled, environment, apiKeyConfigured: !!nextApi, clientTokenConfigured: !!nextClientToken, webhookConfigured: !!nextWebhook });
    return { enabled: value.enabled, environment, apiKeyConfigured: !!nextApi, clientTokenConfigured: !!nextClientToken, webhookSecretConfigured: !!nextWebhook };
  });
}

const PriceInput = z.object({
  billingInterval: z.enum(["month", "year"]),
  providerPriceId: z.string().trim().min(8).max(120),
  amountMinor: z.number().int().min(1).max(100_000_000),
  currency: z.string().trim().regex(/^[A-Z]{3}$/).default("CNY"),
  active: z.boolean().default(true),
  reason: reasonSchema,
}).strict();

export async function createMembershipPrice(input: unknown, actor: string) {
  const value = parseInput(PriceInput, input);
  const [duplicate] = await sql<Array<{ id: number }>>`
    SELECT id FROM membership_prices WHERE billing_interval = ${value.billingInterval} OR provider_price_id = ${value.providerPriceId}`;
  if (duplicate) throw conflict("该周期价格已存在，请编辑现有价格记录。");
  const [price] = await sql<Array<{ id: number }>>`
    INSERT INTO membership_prices (plan, billing_interval, provider_price_id, amount_minor, currency, active, created_by, updated_by)
    VALUES ('premium', ${value.billingInterval}, ${value.providerPriceId}, ${value.amountMinor}, ${value.currency}, ${value.active}, ${actor}, ${actor})
    RETURNING id`;
  await audit(actor, "membership.price.create", `membership-price:${price!.id}`, value.reason, null, { plan: "premium", ...value, reason: undefined });
  return { id: price!.id };
}

const PricePatch = PriceInput.omit({ reason: true }).partial().extend({ reason: reasonSchema }).strict();

export async function updateMembershipPrice(id: number, input: unknown, actor: string) {
  const patch = parseInput(PricePatch, input);
  const [before] = await sql<Array<{ provider_price_id: string; amount_minor: number; currency: string; active: boolean; billing_interval: string }>>`
    SELECT provider_price_id, amount_minor, currency, active, billing_interval FROM membership_prices WHERE id = ${id}`;
  if (!before) return null;
  const next = {
    billingInterval: patch.billingInterval ?? before.billing_interval,
    providerPriceId: patch.providerPriceId ?? before.provider_price_id,
    amountMinor: patch.amountMinor ?? before.amount_minor,
    currency: patch.currency ?? before.currency,
    active: patch.active ?? before.active,
  };
  const [duplicate] = await sql<Array<{ id: number }>>`
    SELECT id FROM membership_prices WHERE id <> ${id}
      AND (provider_price_id = ${next.providerPriceId} OR (plan = 'premium' AND billing_interval = ${next.billingInterval}))`;
  if (duplicate) throw conflict("Paddle 价格 ID 已被其他方案使用。");
  await sql`UPDATE membership_prices SET billing_interval = ${next.billingInterval}, provider_price_id = ${next.providerPriceId}, amount_minor = ${next.amountMinor},
    currency = ${next.currency}, active = ${next.active}, updated_by = ${actor}, updated_at = now() WHERE id = ${id}`;
  await audit(actor, "membership.price.update", `membership-price:${id}`, patch.reason,
    before, next);
  return { id };
}
