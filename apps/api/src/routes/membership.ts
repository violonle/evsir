import { Environment, Paddle } from "@paddle/paddle-node-sdk";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { createPaddleCheckout, MembershipError, paddleWebhookCredentials, processPaddleWebhook, publicMembershipCatalog, readerMembership } from "@evsir/backend/accounts/membership";
import { readerPrincipal } from "@evsir/backend/accounts/auth";
import { sendProblem } from "../http/respond.ts";

const checkoutAttempts = new Map<number, number[]>();
const CHECKOUT_LIMIT = 5;
const CHECKOUT_WINDOW_MS = 15 * 60_000;

function sameOrigin(req: FastifyRequest) {
  if (req.headers["sec-fetch-site"] === "cross-site") return false;
  if (!req.headers.origin) return req.headers["sec-fetch-site"] === undefined || req.headers["sec-fetch-site"] === "same-origin" || req.headers["sec-fetch-site"] === "none";
  try { return new URL(req.headers.origin).origin === new URL(`${req.protocol}://${req.headers.host}`).origin; }
  catch { return false; }
}

function limited(readerId: number) {
  const now = Date.now();
  if (checkoutAttempts.size > 5000) checkoutAttempts.clear();
  const recent = (checkoutAttempts.get(readerId) ?? []).filter((at) => now - at < CHECKOUT_WINDOW_MS);
  recent.push(now);
  checkoutAttempts.set(readerId, recent);
  return recent.length > CHECKOUT_LIMIT;
}

export function registerMembership(app: FastifyInstance) {
  app.get("/api/membership", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const [catalog, reader] = await Promise.all([
      publicMembershipCatalog(),
      readerPrincipal(req.headers.cookie),
    ]);
    return { ...catalog, membership: reader ? await readerMembership(reader.id) : null };
  });

  app.post("/api/membership/checkout", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const reader = await readerPrincipal(req.headers.cookie);
    if (!reader) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "请先登录后购买会员。" });
    if (!sameOrigin(req) || req.headers["x-csrf-token"] !== reader.csrf) {
      return sendProblem(req, reply, { status: 403, code: "csrf_failed", detail: "页面状态已失效，请刷新后重试。" });
    }
    if (limited(reader.id)) return sendProblem(req, reply, { status: 429, code: "rate_limited", detail: "创建支付订单过于频繁，请稍后重试。", retryAfter: 900 });
    const body = req.body && typeof req.body === "object" ? req.body as Record<string, unknown> : {};
    const priceId = typeof body.priceId === "number" ? body.priceId : Number(body.priceId);
    if (!Number.isSafeInteger(priceId) || priceId <= 0) return sendProblem(req, reply, { status: 400, code: "invalid_price", detail: "请选择有效的会员方案。" });
    try {
      return await createPaddleCheckout(reader.id, priceId);
    } catch (error) {
      if (error instanceof MembershipError) return sendProblem(req, reply, { status: error.statusCode, code: error.code, detail: error.message });
      req.log.error({ readerId: reader.id }, "membership checkout failed");
      return sendProblem(req, reply, { status: 503, code: "checkout_unavailable", detail: "支付服务暂时不可用，请稍后重试。" });
    }
  });

  app.post("/api/webhooks/paddle", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const rawBody = (req as FastifyRequest & { paddleRawBody?: Buffer }).paddleRawBody;
    const signature = req.headers["paddle-signature"];
    if (!rawBody || typeof signature !== "string") return sendProblem(req, reply, { status: 401, code: "invalid_webhook", detail: "Webhook signature is required." });

    let credentials: Awaited<ReturnType<typeof paddleWebhookCredentials>>;
    try {
      credentials = await paddleWebhookCredentials();
    } catch {
      req.log.error({ requestId: req.id }, "Paddle webhook credentials are unavailable");
      return sendProblem(req, reply, { status: 503, code: "webhook_unavailable", detail: "Webhook is not configured." });
    }

    const paddle = new Paddle(credentials.apiKey, {
      environment: credentials.environment === "production" ? Environment.production : Environment.sandbox,
    });
    const body = rawBody.toString("utf8");
    let verified: { eventId?: string; eventType?: string; data?: unknown };
    try {
      verified = await paddle.webhooks.unmarshal(body, credentials.webhookSecret, signature) as unknown as typeof verified;
    } catch {
      req.log.warn({ requestId: req.id }, "Paddle webhook signature verification failed");
      return sendProblem(req, reply, { status: 401, code: "invalid_webhook", detail: "Webhook verification failed." });
    }

    let envelope: { event_id?: unknown; event_type?: unknown; data?: unknown };
    try {
      envelope = JSON.parse(body) as typeof envelope;
    } catch {
      return sendProblem(req, reply, { status: 400, code: "invalid_webhook", detail: "Webhook payload is invalid." });
    }
    const eventId = typeof envelope.event_id === "string" ? envelope.event_id : verified.eventId;
    const eventType = typeof envelope.event_type === "string" ? envelope.event_type : verified.eventType;
    const eventData = verified.data ?? envelope.data;
    if (!eventId || !eventType || !eventData) return sendProblem(req, reply, { status: 400, code: "invalid_webhook", detail: "Webhook event is incomplete." });

    try {
      const result = await processPaddleWebhook(eventId, eventType, eventData);
      return reply.code(200).send({ received: true, duplicate: result.duplicate, ignored: result.ignored });
    } catch {
      req.log.error({ requestId: req.id, eventId, eventType }, "Paddle webhook processing failed");
      return sendProblem(req, reply, { status: 503, code: "webhook_processing_failed", detail: "Webhook could not be processed; the payment provider can retry." });
    }
  });
}
