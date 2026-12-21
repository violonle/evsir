// OpenAI-compatible chat calls, always through receipts. Provider/model details and credentials are
// loaded from the encrypted admin catalog; this module owns only the request/receipt adapter.
import type { z } from "zod";
import { gunzipSync } from "node:zlib";
import { config } from "../config.ts";
import { sha256 } from "../lib/ids.ts";
import { completeReceipt, paidRequest, ProviderRejectedError, rejectReceivedResponse } from "./receipts.ts";
import { sql } from "../db.ts";
import { getRuntimeModel } from "./model-catalog.ts";

export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export interface ChatJsonOptions<S extends z.ZodType> {
  model: string;
  purpose: string;
  subject: string;
  promptVersion: string;
  system: string;
  user: string | ContentPart[];
  schema: S;
  temperature?: number;
  maxTokens?: number;
  attemptTag?: string;
  timeoutMs?: number;
  /** false: the model answers in its own text format (no JSON mode); `parse` turns it into the schema's input. */
  json?: boolean;
  parse?: (content: string) => unknown;
  /** Per-request OpenAI-compatible provider options; overrides catalog defaults for this call only. */
  extra?: Record<string, unknown>;
}

export interface ChatJsonResult<T> {
  data: T;
  receiptId: number;
  reused: boolean;
  model: string;
  usage: Record<string, unknown> | null;
}

export class ModelOutputError extends Error {}

function decodeResponseBody(bytes: ArrayBuffer): string {
  let body = Buffer.from(bytes);
  // Fetch decompresses HTTP content-encoding, but the DashScope Chat Completions
  // response can still contain a gzip stream as the body itself.
  if (body[0] === 0x1f && body[1] === 0x8b) {
    try {
      body = gunzipSync(body, { maxOutputLength: 20 * 1024 * 1024 });
    } catch {
      // Keep the original bytes so the normal JSON error path records an unusable response.
    }
  }
  return body.toString("utf8");
}

function extractJson(text: string): unknown {
  let t = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(t);
  if (fence) t = fence[1]!;
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start === -1 || end === -1) throw new ModelOutputError("No JSON object in model output");
  const body = t.slice(start, end + 1);

  // 1. Direct parse & control chars escaping
  try { return JSON.parse(body); } catch {}
  try { return JSON.parse(escapeControlCharsInStrings(body)); } catch {}

  // 2. Fix invalid backslash escapes
  const unescaped = body.replace(/\\([^"\\\/bfnrtu])/g, "$1");
  try { return JSON.parse(unescaped); } catch {}
  try { return JSON.parse(escapeControlCharsInStrings(unescaped)); } catch {}

  // 3. Search backwards for any valid JSON substring
  let rBrace = t.lastIndexOf("}");
  while (rBrace !== -1) {
    let lBrace = t.lastIndexOf("{", rBrace);
    while (lBrace !== -1) {
      const sub = t.slice(lBrace, rBrace + 1);
      try { return JSON.parse(sub); } catch {}
      try { return JSON.parse(escapeControlCharsInStrings(sub)); } catch {}
      try { return JSON.parse(sub.replace(/\\([^"\\\/bfnrtu])/g, "$1")); } catch {}
      lBrace = t.lastIndexOf("{", lBrace - 1);
    }
    rBrace = t.lastIndexOf("}", rBrace - 1);
  }

  return JSON.parse(escapeControlCharsInStrings(body));
}

/** Models sometimes emit raw newlines or tabs inside JSON strings (multi-line posts); escape only those. */
export function escapeControlCharsInStrings(json: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (const ch of json) {
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      else if (ch < " ") {
        out += ch === "\n" ? "\\n" : ch === "\r" ? "\\r" : ch === "\t" ? "\\t" : `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`;
        continue;
      }
    } else if (ch === '"') inString = true;
    out += ch;
  }
  return out;
}

function isConnectFailure(error: unknown): boolean {
  const code = (error as { cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code;
  return ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "ECONNRESET_BEFORE_SEND", "CERT_HAS_EXPIRED"].includes(code ?? "");
}

// 全局单发限流队列：保证进程内向大模型发起的请求绝对严格串行，且每次请求之间强制冷却
let requestQueueTail: Promise<void> = Promise.resolve();
const MIN_REQUEST_INTERVAL_MS = Number(process.env.LLM_REQUEST_INTERVAL_MS || 3500);

async function withGlobalLlmLock<T>(fn: () => Promise<T>): Promise<T> {
  let releaseSlot: () => void = () => {};
  const currentSlot = new Promise<void>((resolve) => {
    releaseSlot = resolve;
  });

  const previousTail = requestQueueTail;
  requestQueueTail = currentSlot;

  await previousTail;

  try {
    return await fn();
  } finally {
    setTimeout(releaseSlot, MIN_REQUEST_INTERVAL_MS);
  }
}

export async function chatJson<S extends z.ZodType>(opts: ChatJsonOptions<S>): Promise<ChatJsonResult<z.infer<S>>> {
  if (!config.modelCallsEnabled) throw new Error("Model calls are disabled (MODEL_CALLS_ENABLED=false)");
  const spec = await getRuntimeModel(opts.model);
  if (!spec) throw new Error(`Unknown or inactive model ${opts.model}`);
  if (!spec.configured || !spec.apiKey) throw new Error(`Model ${opts.model} is not configured in the admin model catalog`);

  const temperature = opts.temperature ?? 0.2;
  const maxTokens = Math.max(opts.maxTokens ?? 1500, 512) + spec.maxTokenBonus;
  const extra = { ...(spec.extra ?? {}), ...(opts.extra ?? {}) };
  const userText = typeof opts.user === "string" ? opts.user : JSON.stringify(opts.user);
  const isKimi = spec.model.toLowerCase().includes("kimi");
  const body: Record<string, unknown> = {
    model: spec.model,
    messages: [
      // A prompt given as one user message (the title/summary prompts) has no system message.
      ...(opts.system ? [{ role: "system", content: opts.system }] : []),
      // Multimodal parts go through as parts; plain objects are sent as JSON text.
      { role: "user", content: typeof opts.user === "string" || Array.isArray(opts.user) ? opts.user : userText },
    ],
    ...(isKimi ? {} : { temperature }),
    max_tokens: maxTokens,
    ...(spec.jsonMode && opts.json !== false ? { response_format: { type: "json_object" } } : {}),
    ...extra,
  };

  const receipt = await paidRequest(
    {
      service: spec.service,
      model: spec.model,
      purpose: opts.purpose,
      subject: opts.subject,
      identity: { model: spec.model, promptVersion: opts.promptVersion, system: sha256(opts.system), user: sha256(userText), temperature, maxTokens, extra },
      requestSummary: { promptVersion: opts.promptVersion, systemHash: sha256(opts.system), userHash: sha256(userText), userChars: userText.length, temperature, maxTokens, extra },
      attemptTag: opts.attemptTag,
    },
    async () => {
      return await withGlobalLlmLock(async () => {
        let started = Date.now();
        let res: Response | null = null;
        let text = "";
        for (let attempt = 0; attempt < 6; attempt++) {
          started = Date.now();
          try {
            res = await fetch(`${spec.baseUrl.replace(/\/$/, "")}/chat/completions`, {
              method: "POST",
              headers: { "content-type": "application/json", authorization: `Bearer ${spec.apiKey}` },
              body: JSON.stringify(body),
              signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
            });
            text = decodeResponseBody(await res.arrayBuffer());
            if (res.status === 400 && "temperature" in body && /temperature/i.test(text)) {
              delete body.temperature;
              continue;
            }
            if (res.status === 429 && attempt < 5) {
              const waitMs = (attempt + 1) * 20_000;
              console.warn(`[RateLimit 429] ${spec.model} TPM limit hit, backing off ${waitMs / 1000}s for sliding window (attempt ${attempt + 1}/5)...`);
              await new Promise((r) => setTimeout(r, waitMs));
              continue;
            }
            break;
          } catch (error) {
            if (attempt < 5 && isConnectFailure(error)) {
              await new Promise((r) => setTimeout(r, 2000));
              continue;
            }
            if (isConnectFailure(error)) throw new ProviderRejectedError(`connect failed: ${String(error)}`, null, true);
            throw error;
          }
        }
        if (!res || !res.ok) {
          const status = res?.status ?? 500;
          const retryable = status === 429 || status >= 500;
          throw new ProviderRejectedError(`HTTP ${status}: ${text.slice(0, 500)}`, status, retryable);
        }
        let json: Record<string, unknown>;
        try {
          json = JSON.parse(text);
        } catch {
          json = { unparsable: text.slice(0, 20000) };
        }
        const usage = (json.usage as Record<string, unknown> | undefined) ?? null;
        return {
          response: { ...json, _latencyMs: Date.now() - started },
          requestId: (json.id as string | undefined) ?? res.headers.get("x-request-id"),
          usage,
          cost: null,
        };
      });
    },
  );

  const response = receipt.response as { choices?: Array<{ message?: { content?: string }; finish_reason?: string }>; usage?: Record<string, unknown> };
  const content = response.choices?.[0]?.message?.content ?? "";
  let parsed: z.infer<S>;
  try {
    parsed = opts.schema.parse(opts.parse ? opts.parse(content) : extractJson(content));
  } catch (error) {
    // Unusable output: record it and let a later attempt pay for a fresh answer.
    await rejectReceivedResponse(receipt.receiptId, `unusable output: ${String(error).slice(0, 500)}`);
    throw new ModelOutputError(`Model ${opts.model} returned unusable output for ${opts.subject}: ${String(error).slice(0, 300)}`);
  }
  return { data: parsed, receiptId: receipt.receiptId, reused: receipt.reused, model: spec.key, usage: response.usage ?? null };
}

export async function markReceiptsCompleted(ids: number[]): Promise<void> {
  for (const id of ids) await completeReceipt(sql, id);
}
