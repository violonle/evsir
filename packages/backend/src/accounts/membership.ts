import { sql } from "../db.ts";
import { decryptProviderSecret } from "../providers/model-vault.ts";

export type ReaderPlan = "free" | "premium" | "diamond";

export interface MembershipPlanSettings {
  plan: ReaderPlan;
  displayName: string;
  description: string;
  benefits: string[];
  watchlistLimit: number | null;
  analystEnabled: boolean;
  updatedAt: string;
}

type MembershipPlanRow = {
  plan: ReaderPlan;
  display_name: string;
  description: string;
  benefits: unknown;
  watchlist_limit: number | null;
  analyst_enabled: boolean;
  updated_at: Date;
};

function membershipPlanFromRow(row: MembershipPlanRow): MembershipPlanSettings {
  if (!Array.isArray(row.benefits) || !row.benefits.every((benefit) => typeof benefit === "string")) {
    throw new Error(`Membership plan ${row.plan} has invalid benefits data`);
  }
  return {
    plan: row.plan,
    displayName: row.display_name,
    description: row.description,
    benefits: row.benefits,
    watchlistLimit: row.watchlist_limit,
    analystEnabled: row.analyst_enabled,
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function membershipPlanSettings(plan: ReaderPlan): Promise<MembershipPlanSettings> {
  const [row] = await sql<MembershipPlanRow[]>`
    SELECT plan, display_name, description, benefits, watchlist_limit, analyst_enabled, updated_at
    FROM membership_plan_settings WHERE plan = ${plan}`;
  if (!row) throw new Error(`Membership plan settings are missing for ${plan}`);
  return membershipPlanFromRow(row);
}

export async function membershipPlanCatalog(): Promise<Record<ReaderPlan, MembershipPlanSettings>> {
  const rows = await sql<MembershipPlanRow[]>`
    SELECT plan, display_name, description, benefits, watchlist_limit, analyst_enabled, updated_at
    FROM membership_plan_settings ORDER BY CASE plan WHEN 'free' THEN 0 ELSE 1 END`;
  const plans = Object.fromEntries(rows.map((row) => [row.plan, membershipPlanFromRow(row)])) as Partial<Record<ReaderPlan, MembershipPlanSettings>>;
  if (!plans.free || !plans.premium || !plans.diamond) throw new Error("Membership plan settings are incomplete");
  return { free: plans.free, premium: plans.premium, diamond: plans.diamond };
}

export class MembershipError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export async function readerPlan(readerId: number): Promise<ReaderPlan> {
  const [row] = await sql<{ plan: string | null; premium: boolean }[]>`
    SELECT (
      SELECT g.plan FROM reader_manual_memberships g
      WHERE g.reader_id = ${readerId} AND g.revoked_at IS NULL
        AND g.starts_at <= now() AND (g.expires_at IS NULL OR g.expires_at > now())
      ORDER BY g.created_at DESC LIMIT 1
    ) AS plan,
    (
      EXISTS (
        SELECT 1 FROM reader_manual_memberships g
        WHERE g.reader_id = ${readerId} AND g.revoked_at IS NULL
          AND g.starts_at <= now() AND (g.expires_at IS NULL OR g.expires_at > now())
      ) OR EXISTS (
        SELECT 1 FROM reader_subscriptions s
        WHERE s.reader_id = ${readerId} AND s.status IN ('active', 'trialing', 'past_due')
          AND s.current_period_end IS NOT NULL AND s.current_period_end > now()
      )
    ) AS premium`;
  if (row?.plan === "diamond") return "diamond";
  return row?.premium ? "premium" : "free";
}

export async function readerMembership(readerId: number) {
  const [grant] = await sql<Array<{ id: number; expires_at: Date | null }>>`
    SELECT id, expires_at FROM reader_manual_memberships
    WHERE reader_id = ${readerId} AND revoked_at IS NULL
      AND starts_at <= now() AND (expires_at IS NULL OR expires_at > now())
    ORDER BY created_at DESC LIMIT 1`;
  const [subscription] = await sql<Array<{ status: string; current_period_end: Date | null; billing_interval: string }>>`
    SELECT status, current_period_end, billing_interval FROM reader_subscriptions
    WHERE reader_id = ${readerId} AND status IN ('active', 'trialing', 'past_due')
      AND current_period_end IS NOT NULL AND current_period_end > now()
    ORDER BY created_at DESC LIMIT 1`;
  return {
    plan: grant || subscription ? "premium" as const : "free" as const,
    source: subscription ? "paddle" as const : grant ? "manual" as const : "free" as const,
    expiresAt: subscription?.current_period_end?.toISOString() ?? grant?.expires_at?.toISOString() ?? null,
    subscriptionStatus: subscription?.status ?? null,
    billingInterval: subscription?.billing_interval ?? null,
  };
}

export async function publicMembershipCatalog() {
  const [[payment], plans, prices] = await Promise.all([
    sql<Array<{
      enabled: boolean; paddle_environment: "sandbox" | "production";
      paddle_client_token_ciphertext: string | null; paddle_client_token_iv: string | null; paddle_client_token_tag: string | null;
      has_api_key: boolean; has_webhook_secret: boolean;
    }>>`
    SELECT enabled, paddle_environment, paddle_client_token_ciphertext, paddle_client_token_iv, paddle_client_token_tag,
      paddle_api_key_ciphertext IS NOT NULL AS has_api_key,
      paddle_webhook_secret_ciphertext IS NOT NULL AS has_webhook_secret
    FROM membership_payment_config WHERE id = 1`,
    membershipPlanCatalog(),
    sql<Array<{ id: number; billing_interval: string; amount_minor: number; currency: string }>>`
      SELECT id, billing_interval, amount_minor, currency FROM membership_prices
      WHERE active ORDER BY amount_minor, billing_interval`,
  ]);
  const hasClientToken = !!payment?.paddle_client_token_ciphertext && !!payment.paddle_client_token_iv && !!payment.paddle_client_token_tag;
  const enabled = !!payment?.enabled && payment.has_api_key && payment.has_webhook_secret && hasClientToken && prices.length > 0;
  const clientToken = enabled && payment
    ? decryptProviderSecret({
      ciphertext: payment.paddle_client_token_ciphertext!,
      iv: payment.paddle_client_token_iv!,
      tag: payment.paddle_client_token_tag!,
    }, "paddle-client-token")
    : null;
  return {
    enabled,
    environment: payment?.paddle_environment ?? "sandbox",
    clientToken: enabled ? clientToken : null,
    plans,
    prices: prices.map((price) => ({
      id: price.id,
      plan: "premium" as const,
      billingInterval: price.billing_interval,
      amountMinor: price.amount_minor,
      currency: price.currency,
    })),
  };
}

interface PaddleConfigRow {
  enabled: boolean;
  paddle_environment: "sandbox" | "production";
  paddle_api_key_ciphertext: string | null;
  paddle_api_key_iv: string | null;
  paddle_api_key_tag: string | null;
  paddle_webhook_secret_ciphertext: string | null;
  paddle_webhook_secret_iv: string | null;
  paddle_webhook_secret_tag: string | null;
}

async function paddleCredentials() {
  const [row] = await sql<PaddleConfigRow[]>`
    SELECT enabled, paddle_environment, paddle_api_key_ciphertext, paddle_api_key_iv, paddle_api_key_tag,
      paddle_webhook_secret_ciphertext, paddle_webhook_secret_iv, paddle_webhook_secret_tag
    FROM membership_payment_config WHERE id = 1`;
  if (!row?.enabled || !row.paddle_api_key_ciphertext || !row.paddle_api_key_iv || !row.paddle_api_key_tag ||
      !row.paddle_webhook_secret_ciphertext || !row.paddle_webhook_secret_iv || !row.paddle_webhook_secret_tag) {
    throw new MembershipError("会员支付尚未配置。", 503, "membership_unavailable");
  }
  const apiKey = decryptProviderSecret({
    ciphertext: row.paddle_api_key_ciphertext,
    iv: row.paddle_api_key_iv,
    tag: row.paddle_api_key_tag,
  }, "paddle-api-key");
  const webhookSecret = decryptProviderSecret({
    ciphertext: row.paddle_webhook_secret_ciphertext,
    iv: row.paddle_webhook_secret_iv,
    tag: row.paddle_webhook_secret_tag,
  }, "paddle-webhook-secret");
  const environment = apiKey.startsWith("pdl_live_apikey_") ? "production" : apiKey.startsWith("pdl_sdbx_apikey_") ? "sandbox" : null;
  if (!environment || environment !== row.paddle_environment) throw new MembershipError("Paddle API Key 与支付环境不匹配。", 503, "membership_unavailable");
  return { apiKey, webhookSecret, environment };
}

export async function paddleWebhookCredentials(): Promise<{ apiKey: string; webhookSecret: string; environment: "production" | "sandbox" }> {
  const [row] = await sql<PaddleConfigRow[]>`
    SELECT enabled, paddle_environment, paddle_api_key_ciphertext, paddle_api_key_iv, paddle_api_key_tag,
      paddle_webhook_secret_ciphertext, paddle_webhook_secret_iv, paddle_webhook_secret_tag
    FROM membership_payment_config WHERE id = 1`;
  if (!row?.paddle_api_key_ciphertext || !row.paddle_api_key_iv || !row.paddle_api_key_tag ||
      !row.paddle_webhook_secret_ciphertext || !row.paddle_webhook_secret_iv || !row.paddle_webhook_secret_tag) {
    throw new MembershipError("会员支付尚未配置 webhook secret。", 503, "membership_unavailable");
  }
  const apiKey = decryptProviderSecret({
    ciphertext: row.paddle_api_key_ciphertext!,
    iv: row.paddle_api_key_iv!,
    tag: row.paddle_api_key_tag!,
  }, "paddle-api-key");
  const webhookSecret = decryptProviderSecret({
    ciphertext: row.paddle_webhook_secret_ciphertext,
    iv: row.paddle_webhook_secret_iv,
    tag: row.paddle_webhook_secret_tag,
  }, "paddle-webhook-secret");
  const environment = apiKey.startsWith("pdl_live_apikey_") ? "production" : apiKey.startsWith("pdl_sdbx_apikey_") ? "sandbox" : null;
  if (!environment || environment !== row.paddle_environment) throw new MembershipError("Paddle API Key 与支付环境不匹配。", 503, "membership_unavailable");
  return { apiKey, webhookSecret, environment };
}

export async function createPaddleCheckout(readerId: number, priceId: number) {
  const currentPlan = await readerPlan(readerId);
  if (currentPlan === "premium") throw new MembershipError("当前账户已拥有高级会员。", 409, "already_premium");

  const [price] = await sql<Array<{ provider_price_id: string }>>`
    SELECT provider_price_id FROM membership_prices WHERE id = ${priceId} AND plan = 'premium' AND active`;
  if (!price) throw new MembershipError("该会员方案暂不可购买。", 404, "membership_price_not_found");

  const { apiKey, environment } = await paddleCredentials();
  const response = await fetch(`https://${environment === "production" ? "api" : "sandbox-api"}.paddle.com/transactions`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      items: [{ price_id: price.provider_price_id, quantity: 1 }],
      custom_data: { reader_id: String(readerId), plan: "premium" },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new MembershipError("暂时无法创建会员结账，请稍后重试。", 503, "checkout_unavailable");
  }
  const payload = await response.json() as { data?: { id?: string; checkout?: { url?: string | null } | null } };
  if (!payload.data?.id) throw new MembershipError("支付服务没有返回有效的交易编号。", 503, "checkout_unavailable");
  return { transactionId: payload.data.id };
}

type PaddleEventData = Record<string, unknown>;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function dateValue(value: unknown): Date | null {
  const str = stringValue(value);
  if (!str) return null;
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function paddlePriceId(data: PaddleEventData): string | null {
  const first = Array.isArray(data.items) ? record(data.items[0]) : {};
  const price = record(first.price);
  return stringValue(price.id) ?? stringValue(first.price_id);
}

function paddleBillingPeriod(data: PaddleEventData) {
  const period = record(data.currentBillingPeriod ?? data.current_billing_period ?? data.billing_period);
  return {
    start: dateValue(period.startsAt ?? period.starts_at),
    end: dateValue(period.endsAt ?? period.ends_at),
  };
}

function paddleSubscriptionId(eventType: string, data: PaddleEventData): string | null {
  if (eventType.startsWith("subscription.")) return stringValue(data.id) ?? stringValue(data.subscriptionId) ?? stringValue(data.subscription_id);
  return stringValue(data.subscriptionId) ?? stringValue(data.subscription_id);
}

function paddleStatus(eventType: string, data: PaddleEventData): string | null {
  if (eventType === "subscription.canceled") return "canceled";
  if (eventType === "subscription.past_due" || eventType === "transaction.payment_failed") return "past_due";
  if (eventType === "subscription.paused") return "paused";
  if (eventType === "subscription.resumed" || eventType === "subscription.activated" || eventType === "transaction.completed") return "active";
  return stringValue(data.status);
}

export async function processPaddleWebhook(eventId: string, eventType: string, rawData: unknown) {
  const data = record(rawData);
  const subscriptionId = paddleSubscriptionId(eventType, data);
  if (!subscriptionId) return { duplicate: false, ignored: true };
  const customData = record(data.customData ?? data.custom_data);
  const rawReaderId = customData.readerId ?? customData.reader_id;
  const readerId = typeof rawReaderId === "number" && Number.isSafeInteger(rawReaderId)
    ? rawReaderId
    : typeof rawReaderId === "string" && /^\d+$/.test(rawReaderId)
      ? Number(rawReaderId)
      : null;
  const customerId = stringValue(data.customerId) ?? stringValue(data.customer_id);
  const priceId = paddlePriceId(data);
  const status = paddleStatus(eventType, data);
  const period = paddleBillingPeriod(data);
  const scheduled = record(data.scheduledChange ?? data.scheduled_change);

  return sql.begin(async (tx) => {
    const [newEvent] = await tx<{ event_id: string }[]>`
      INSERT INTO membership_webhook_events (event_id, event_type)
      VALUES (${eventId}, ${eventType}) ON CONFLICT DO NOTHING RETURNING event_id`;
    if (!newEvent) return { duplicate: true, ignored: false };

    if (!status) return { duplicate: false, ignored: true };

    const [existing] = await tx<Array<{ reader_id: number; provider_price_id: string }>>`
      SELECT reader_id, provider_price_id FROM reader_subscriptions WHERE provider_subscription_id = ${subscriptionId} FOR UPDATE`;
    const resolvedReaderId = readerId ?? existing?.reader_id ?? (customerId
      ? (await tx<Array<{ id: number }>>`SELECT id FROM reader_users WHERE paddle_customer_id = ${customerId}`)[0]?.id ?? null
      : null);
    if (resolvedReaderId === null) return { duplicate: false, ignored: true };

    const resolvedPriceId = priceId ?? existing?.provider_price_id ?? null;
    if (!resolvedPriceId) return { duplicate: false, ignored: true };
    const [configuredPrice] = await tx<Array<{ plan: string; billing_interval: string }>>`
      SELECT plan, billing_interval FROM membership_prices WHERE provider_price_id = ${resolvedPriceId}`;
    if (!configuredPrice) return { duplicate: false, ignored: true };

    const [user] = await tx<Array<{ id: number }>>`SELECT id FROM reader_users WHERE id = ${resolvedReaderId} FOR UPDATE`;
    if (!user) return { duplicate: false, ignored: true };

    await tx`
      INSERT INTO reader_subscriptions (
        reader_id, provider, provider_subscription_id, paddle_customer_id, provider_price_id,
        plan, billing_interval, status, current_period_start, current_period_end, cancel_at_period_end, canceled_at
      ) VALUES (
        ${resolvedReaderId}, 'paddle', ${subscriptionId}, ${customerId}, ${resolvedPriceId}, 'premium',
        ${configuredPrice.billing_interval}, ${status}, ${period.start}, ${period.end}, ${stringValue(scheduled.action) === "cancel"},
        ${status === "canceled" ? new Date() : null}
      )
      ON CONFLICT (provider_subscription_id) DO UPDATE SET
        paddle_customer_id = coalesce(EXCLUDED.paddle_customer_id, reader_subscriptions.paddle_customer_id),
        provider_price_id = EXCLUDED.provider_price_id,
        billing_interval = EXCLUDED.billing_interval,
        status = EXCLUDED.status,
        current_period_start = coalesce(EXCLUDED.current_period_start, reader_subscriptions.current_period_start),
        current_period_end = coalesce(EXCLUDED.current_period_end, reader_subscriptions.current_period_end),
        cancel_at_period_end = EXCLUDED.cancel_at_period_end,
        canceled_at = CASE WHEN EXCLUDED.status = 'canceled' THEN coalesce(reader_subscriptions.canceled_at, now()) ELSE NULL END,
        updated_at = now()`;
    if (customerId) await tx`UPDATE reader_users SET paddle_customer_id = ${customerId}, updated_at = now() WHERE id = ${resolvedReaderId}`;
    return { duplicate: false, ignored: false };
  });
}
