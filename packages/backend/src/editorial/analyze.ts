// analyzeArticle: the judging and writing steps, each with its own prompt from the industry pack
// (industry/prompts/):
//   1. prefilter: does the material belong to this industry at all (wide recall). Only BLOCK stops an
//      item; UNKNOWN goes on like PASS (a BLOCK given while material is missing counts as UNKNOWN);
//   2. score: two independent scores against the source tier's threshold (industry/selection.ts) decide 精选;
//   3. writing: the Chinese title, summary and reason by the content understanding for selected and
//      near-selected items, by the cheaper title/summary prompts for the rest;
//   4. structure (no reader-facing text): category, tags, subject companies and the fact frame the
//      topics and the event grouping need; it runs beside the scoring.
// Material with only a title or a feed summary has its article page fetched before it is judged.
import { z } from "zod";
import { CATEGORY_KEYS } from "@evsir/contracts/taxonomy";
import { CATEGORIES } from "@evsir/industry/taxonomy";
import { SELECTION } from "@evsir/industry/selection";
import { getEditorialSelectionPolicy, type EditorialSelectionPolicy } from "./selection-policy.ts";
import { sql } from "../db.ts";
import { chatJson, type ContentPart } from "../providers/llm.ts";
import { getRuntimeModel } from "../providers/model-catalog.ts";
import { completeReceipt, ProviderRejectedError } from "../providers/receipts.ts";
import { collapseWhitespace } from "../lib/text.ts";
import { modelFor } from "./models.ts";
import { buildMaterial, firstImagePart, loadAnalyzeInput, type AnalyzeInputArticle } from "./input.ts";
import { pageFetchable } from "../content/extract.ts";
import { shutdownSignal } from "../jobs/queue.ts";
import { GRAPH_ENTITY_TYPES, graphEntityId, normalizeGraphEntities, type GraphEntityCandidate } from "../intelligence/entities.ts";
import {
  buildArticlePrompt, buildLongTweetPrompt, buildShortTweetPrompt, finalizeCopy, isShortTweetInput, looksZh, MAX_BODY_CHARS, missingEvidence,
  needsShortTweetTranslation, parseTranslateOutput, PREFILTER_SYSTEM, prefilterUser, translateInputOf, understandSystem, understandUser,
  type IdentityGuard,
} from "./writing.ts";
import { CATEGORY_BY_ITEM_TYPE, CATEGORY_GUIDE, CATEGORY_TAGS, ITEM_TYPES, loadEditorialVocabulary, normalizeTags, type EditorialVocabulary } from "./vocabulary.ts";
import { promptText, promptVersion } from "./prompts.ts";

export { buildMaterial, loadAnalyzeInput, type AnalyzeInputArticle };

export const PROMPT_VERSIONS = {
  prefilter: promptVersion("prefilter"),
  score: promptVersion("selection-score"),
  understand: promptVersion("understand"),
  summarize: promptVersion("summarize-article", "summarize-article-empty", "summarize-short-post", "summarize-short-post-quoted", "summarize-long-post", "summarize-long-post-quoted", "identity-context"),
  structure: promptVersion("structure"),
} as const;
/** Every step's prompt, as stored on each judgement. */
export const ANALYZE_PROMPT_VERSION = Object.values(PROMPT_VERSIONS).join("+");

// ── Scoring ───────────────────────────────────────────────────────────────────────────────

/** EVSir keeps two independent scoring calls; each returns four score dimensions. */
export const SCORE_CALLS = 2;

/** Unselected items above this mean are written like selected ones. */
export const UNDERSTAND_FLOOR = SELECTION.understandFloor;

/**
 * Call parameters per score model. The GLM scorer runs at temperature 1 with high reasoning (the model
 * registry adds top_p and thinking) and up to 180 s per call.
 */
const SCORE_CALL: Record<string, { temperature: number; maxTokens: number; timeoutMs: number }> = {
  "glm-5.3-flash-selection": { temperature: 1, maxTokens: 65_536, timeoutMs: 180_000 },
};
const scoreCall = (model: string) => SCORE_CALL[model] ?? { temperature: 0.2, maxTokens: 1024, timeoutMs: 120_000 };

/** The score prompt: the industry's taste (industry/prompts/selection-score.md). */
export const SCORE_SYSTEM = promptText("selection-score");

const ScoreValue = z.coerce.number().int().min(0).max(100);
export const ScoreSchema = z.object({
  importance: ScoreValue,
  novelty: ScoreValue,
  trend: ScoreValue,
  recency: ScoreValue,
});
export type ScoreDimensions = z.infer<typeof ScoreSchema>;
export type AveragedScoreDimensions = { [K in keyof ScoreDimensions]: number };

export function weightedScore(scores: AveragedScoreDimensions, policy: EditorialSelectionPolicy): number {
  const w = policy.weights;
  return scores.importance * w.importance + scores.novelty * w.novelty + scores.trend * w.trend + scores.recency * w.recency;
}

function averageScores(values: ScoreDimensions[]): AveragedScoreDimensions | null {
  if (values.length !== SCORE_CALLS) return null;
  return {
    importance: values.reduce((sum, score) => sum + score.importance, 0) / SCORE_CALLS,
    novelty: values.reduce((sum, score) => sum + score.novelty, 0) / SCORE_CALLS,
    trend: values.reduce((sum, score) => sum + score.trend, 0) / SCORE_CALLS,
    recency: values.reduce((sum, score) => sum + score.recency, 0) / SCORE_CALLS,
  };
}

const SCORE_TIME = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});

/** The score input's time: Beijing time, ISO 8601 with +08:00 (the form the prompt was tuned on). */
export function scoreInputTime(at: Date): string {
  const ms = at.getTime() % 1000;
  return `${SCORE_TIME.format(at).replace(" ", "T")}${ms ? `.${String(ms).padStart(3, "0")}` : ""}+08:00`;
}

/**
 * The score input: no source facts (the prompt forbids guessing them), the publication time, the
 * original title (items are scored before any Chinese copy exists) and the whole body.
 */
export function buildScoreInput(a: AnalyzeInputArticle): string {
  let body: string;
  if (a.xPost) {
    const quoted = a.xPost.quoted?.text ? `\n\n[引用 ${a.xPost.quoted.handle ? `@${a.xPost.quoted.handle}` : "原推文"}]：${a.xPost.quoted.text}` : "";
    body = `${String(a.xPost.text ?? "").trim()}${quoted}`.trim();
  } else {
    body = (a.bodyText ?? a.excerpt ?? "").trim();
  }
  if (!body) body = a.title;
  const at = a.publishedAt ?? a.discoveredAt ?? null;
  return [
    "请按系统规则分别评估 importance、novelty、trend、recency 四项。只返回四项整数分，不计算总分或判断精选。",
    `【发布时间（北京时间）】\n${at ? scoreInputTime(at) : ""}`,
    `【标题】\n${a.title.trim()}`,
    `【完整正文】\n${body.length > MAX_BODY_CHARS ? body.slice(0, MAX_BODY_CHARS) : body}`,
  ].join("\n\n");
}

// ── Step outputs ──────────────────────────────────────────────────────────────────────────

const PrefilterSchema = z.object({
  label: z.preprocess((v) => String(v ?? "").trim().toUpperCase(), z.enum(["PASS", "BLOCK", "UNKNOWN"])),
  reason: z.string().max(200).catch(""),
});

const FactSchema = z
  .object({
    title: z.string().max(80),
    subject: z.string().max(80).nullable().optional(),
    action: z.string().max(80).nullable().optional(),
    object: z.string().max(160).nullable().optional(),
    occurredAt: z.string().nullable().optional(),
  })
  .nullable()
  .catch(null);

const StructureSchema = z.object({
  category: z.enum(CATEGORY_KEYS).nullable().catch(null),
  tags: z.array(z.string()).max(12).catch([]),
  subjects: z.array(z.string()).max(6).catch([]),
  graphEntities: z.array(z.object({
    name: z.string().trim().min(1).max(120),
    type: z.enum(GRAPH_ENTITY_TYPES),
  })).max(20).catch([]),
  fact: FactSchema,
});

const UnderstandSchema = z.object({
  itemType: z.enum(ITEM_TYPES),
  authorRole: z.enum(["principal", "observer", "relayer"]).catch("relayer"),
  tags: z.array(z.string()).max(12).catch([]),
  editorialJudgment: z.string().max(400).catch(""),
  whyItMatters: z.array(z.string().trim().min(1).max(160)).max(4).catch([]),
  titleZh: z.string().trim().min(1).max(200),
  summaryZh: z.string().trim().min(1).max(4000),
});

const SummarizeSchema = z.object({ titleZh: z.string(), summaryZh: z.string(), bodyZh: z.string() });

const ZH_COUNT = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];

/** The structure step's prompt uses the admin-managed tag and entity catalogues. */
function structureSystem(vocabulary: EditorialVocabulary) {
  return promptText("structure", {
    categoryCount: ZH_COUNT[CATEGORIES.length] ?? String(CATEGORIES.length),
    categoryGuide: CATEGORY_GUIDE,
    categoryTags: CATEGORY_TAGS.join("、"),
    topicTags: vocabulary.topicTags.join("、"),
    entityTags: vocabulary.entityTags.join("、"),
    entities: Object.entries(vocabulary.entities).map(([id, entity]) => `${id}（${entity.aliases.slice(0, 3).join("/")}）`).join("，"),
  });
}

export interface AnalysisRun {
  selectionPolicy: EditorialSelectionPolicy;
  sourceTier: string;
  publishStatus: "published" | "pending_review" | "draft";
  prefilter: { label: "PASS" | "BLOCK" | "UNKNOWN"; reason: string; model: string; receiptId: number; reused: boolean };
  /** Two paid, independent EVSir four-dimension assessments. */
  scores: {
    model: string;
    values: ScoreDimensions[];
    mean: AveragedScoreDimensions | null;
    overallScore: number | null;
    receiptIds: number[];
    reused: boolean;
    refused?: boolean;
  } | null;
  /** The reader-facing copy: `understand` (selected, near-selected), `summarize`, `verbatim` (a Chinese short post), `none`. */
  writing: {
    kind: "understand" | "summarize" | "verbatim" | "none";
    model: string | null;
    titleZh: string;
    summaryZh: string;
    reasonZh: string | null;
    whyItMatters: string[];
    tags: string[] | null;
    itemType?: string;
    authorRole?: string;
    identityGuard?: IdentityGuard;
    receiptIds: number[];
    reused: boolean;
  } | null;
  structure: { model: string; category: string | null; tags: string[]; subjects: string[]; entityTags: string[]; graphEntities: GraphEntityCandidate[]; fact: z.infer<typeof FactSchema>; receiptId: number; reused: boolean } | null;
}

const isContentFilter = (error: unknown) => error instanceof ProviderRejectedError && !error.retryable && /contentFilter|"1301"/.test(error.message);

/** Only a title or a feed summary, and a page to fetch: the article is judged on the page. */
export function waitsForPage(a: AnalyzeInputArticle): boolean {
  return a.bodyStatus === "pending" && !a.bodyText && !a.xPost && pageFetchable(a.url, a.source.kind);
}

type StepOpts = { attemptTag?: string; scoreModel?: string; selectionPolicy?: EditorialSelectionPolicy; stages?: "selection" | "all" };
export class AnalysisInterruptedError extends Error {}

function checkAnalysisRunning() {
  if (shutdownSignal.signal.aborted) throw new AnalysisInterruptedError("worker shutting down between analysis stages");
}

const subjectOf = (a: AnalyzeInputArticle) => `article:${a.id}@${a.revision}`;
const tagged = (attemptTag: string | undefined, step: string) => [attemptTag, step].filter(Boolean).join(":") || undefined;

async function runPrefilter(a: AnalyzeInputArticle, opts: StepOpts): Promise<AnalysisRun["prefilter"]> {
  const model = await modelFor("prefilter");
  checkAnalysisRunning();
  const res = await chatJson({
    model,
    purpose: "prefilter_article",
    subject: subjectOf(a),
    promptVersion: PROMPT_VERSIONS.prefilter,
    system: PREFILTER_SYSTEM,
    user: prefilterUser(a),
    schema: PrefilterSchema,
    temperature: 0,
    maxTokens: 512,
    attemptTag: opts.attemptTag,
  });
  // A BLOCK without material to back it counts as UNKNOWN (which goes on).
  const label = res.data.label === "BLOCK" && missingEvidence(a) ? "UNKNOWN" : res.data.label;
  return { label, reason: res.data.reason, model: res.model, receiptId: res.receiptId, reused: res.reused };
}

async function runScores(a: AnalyzeInputArticle, policy: EditorialSelectionPolicy, opts: StepOpts): Promise<NonNullable<AnalysisRun["scores"]>> {
  const model = opts.scoreModel ?? (await modelFor("score"));
  const call = scoreCall(model);
  const input = buildScoreInput(a);
  const values: ScoreDimensions[] = [];
  const receiptIds: number[] = [];
  let reused = true;
  // One after the other: the second call reuses the provider's cached prompt.
  for (let i = 0; i < SCORE_CALLS; i++) {
    checkAnalysisRunning();
    try {
      const res = await chatJson({
        model, purpose: "score_article", subject: subjectOf(a), promptVersion: PROMPT_VERSIONS.score, system: SCORE_SYSTEM, user: input,
        schema: ScoreSchema, temperature: call.temperature, maxTokens: call.maxTokens, timeoutMs: call.timeoutMs,
        // Each call is its own paid request; an explicit re-evaluation gets new ones.
        attemptTag: tagged(opts.attemptTag, `score-${i + 1}`),
      });
      values.push(res.data);
      receiptIds.push(res.receiptId);
      reused &&= res.reused;
    } catch (error) {
      // The model's content filter declines the material (Zhipu 1301): it still needs review.
      if (isContentFilter(error)) return { model, values, mean: null, overallScore: null, receiptIds, reused: false, refused: true };
      throw error;
    }
  }
  const mean = averageScores(values);
  return {
    model,
    values,
    mean,
    overallScore: mean ? weightedScore(mean, policy) : null,
    receiptIds,
    reused,
  };
}

async function runStructure(a: AnalyzeInputArticle, opts: StepOpts, vocabulary: EditorialVocabulary): Promise<NonNullable<AnalysisRun["structure"]>> {
  const model = await modelFor("structure");
  const runtimeModel = await getRuntimeModel(model);
  const requestExtra = runtimeModel?.service === "dashscope" && /^deepseek-v4(?:-|$)/.test(runtimeModel.model)
    ? { enable_thinking: false }
    : undefined;
  checkAnalysisRunning();
  const res = await chatJson({
    model,
    purpose: "structure_article",
    subject: subjectOf(a),
    promptVersion: PROMPT_VERSIONS.structure,
    system: structureSystem(vocabulary),
    user: buildMaterial(a),
    schema: StructureSchema,
    temperature: 0.2,
    maxTokens: 1600,
    timeoutMs: 180_000,
    extra: requestExtra,
    attemptTag: tagged(opts.attemptTag, "structure"),
  });
  const subjects = [...new Set(res.data.subjects.map((s) => s.trim().toLowerCase()).filter((s) => s in vocabulary.entities))];
  const entityTags = [...new Set(subjects.map((id) => vocabulary.entities[id]?.displayTag).filter((name): name is string => !!name))];
  return {
    model: res.model,
    category: res.data.category,
    tags: normalizeTags(res.data.tags, vocabulary),
    subjects,
    entityTags,
    graphEntities: normalizeGraphEntities(res.data.graphEntities),
    fact: res.data.fact,
    receiptId: res.receiptId,
    reused: res.reused,
  };
}

/** The content understanding; null when the model's content filter declines the material. */
async function runUnderstand(a: AnalyzeInputArticle, opts: StepOpts, vocabulary: EditorialVocabulary): Promise<AnalysisRun["writing"]> {
  const model = await modelFor("understand");
  const text = understandUser(a);
  const input = translateInputOf(a, vocabulary);
  const call = (image: ContentPart | null) => {
    checkAnalysisRunning();
    return chatJson({
      model, purpose: "understand_article", subject: subjectOf(a), promptVersion: PROMPT_VERSIONS.understand, system: understandSystem(vocabulary),
      user: image ? [{ type: "text", text }, image] : text, schema: UnderstandSchema, temperature: 0.2, maxTokens: 16_384,
      timeoutMs: 180_000, attemptTag: tagged(opts.attemptTag, "understand"),
    });
  };
  // A model that is known not to read images gets the text only.
  const image = (await getRuntimeModel(model))?.vision ? await firstImagePart(a) : null;
  let res: Awaited<ReturnType<typeof call>>;
  try {
    res = await call(image);
  } catch (error) {
    if (isContentFilter(error)) return null;
    // The model refused the image (download, format): the text is written without it.
    if (!image || !(error instanceof ProviderRejectedError) || error.retryable) throw error;
    try {
      res = await call(null);
    } catch (retryError) {
      if (isContentFilter(retryError)) return null;
      throw retryError;
    }
  }
  const d = res.data;
  const copy = finalizeCopy(input, { titleZh: d.titleZh, summaryZh: d.summaryZh });
  return {
    kind: "understand", model: res.model, titleZh: copy.titleZh, summaryZh: copy.summaryZh, reasonZh: d.editorialJudgment.trim() || null,
    whyItMatters: d.whyItMatters.map((point) => point.trim()).filter(Boolean),
    tags: normalizeTags(d.tags, vocabulary, { fallbackCategory: CATEGORY_BY_ITEM_TYPE[d.itemType] }), itemType: d.itemType, authorRole: d.authorRole,
    identityGuard: copy.identityGuard, receiptIds: [res.receiptId], reused: res.reused,
  };
}

/** The title/summary prompts (articles, long and short posts). */
async function runSummarize(a: AnalyzeInputArticle, opts: StepOpts, vocabulary: EditorialVocabulary): Promise<NonNullable<AnalysisRun["writing"]>> {
  const t = translateInputOf(a, vocabulary);
  const isX = t.sourceKind === "x_search";
  const short = isShortTweetInput(t);
  const main = collapseWhitespace(t.mainText || t.title);
  const plain = { reasonZh: null, whyItMatters: [] as string[], tags: null, receiptIds: [] as number[], reused: true };
  // A short post already in Chinese is its own copy, and too little text is not written up from a title.
  if (short && !needsShortTweetTranslation(main)) return { kind: "verbatim", model: null, titleZh: main, summaryZh: main, ...plain };
  if (!short && t.text.trim().length < 20) return { kind: "none", model: null, titleZh: looksZh(t.title) ? t.title : "", summaryZh: "", ...plain };
  const model = await modelFor("summarize");
  checkAnalysisRunning();
  const res = await chatJson({
    model,
    purpose: "summarize_article",
    subject: subjectOf(a),
    promptVersion: PROMPT_VERSIONS.summarize,
    system: "",
    user: short ? buildShortTweetPrompt(t) : isX ? buildLongTweetPrompt(t) : buildArticlePrompt(t),
    schema: SummarizeSchema,
    json: false,
    parse: parseTranslateOutput,
    temperature: 0.2,
    maxTokens: 2048,
    attemptTag: tagged(opts.attemptTag, "summarize"),
  });
  const p = res.data;
  const draft = short
    ? { titleZh: p.titleZh || (looksZh(main) ? main : ""), summaryZh: p.bodyZh || p.summaryZh }
    : isX
      ? { titleZh: p.titleZh, summaryZh: p.summaryZh || p.bodyZh }
      : { titleZh: p.titleZh || (looksZh(t.title) ? t.title : ""), summaryZh: p.summaryZh };
  const copy = finalizeCopy(t, draft);
  return { kind: "summarize", model: res.model, titleZh: copy.titleZh, summaryZh: copy.summaryZh, reasonZh: null, whyItMatters: [], tags: null, identityGuard: copy.identityGuard, receiptIds: [res.receiptId], reused: res.reused };
}

/**
 * Runs the steps on the material as it is (or reuses their receipts) without writing business results.
 * `stages: "selection"` stops after the scores (SelectBench).
 */
export async function runAnalysis(a: AnalyzeInputArticle, opts: StepOpts & { stages?: "selection" | "all" } = {}): Promise<AnalysisRun> {
  checkAnalysisRunning();
  const selectionPolicy = opts.selectionPolicy ?? await getEditorialSelectionPolicy();
  const prefilter = await runPrefilter(a, opts);
  // UNKNOWN is let through (its material is as complete as it will get); BLOCK stops here.
  if (prefilter.label === "BLOCK") {
    return { selectionPolicy, sourceTier: a.source.tier, publishStatus: "draft", prefilter, scores: null, writing: null, structure: null };
  }
  if (opts.stages === "selection") {
    const scores = await runScores(a, selectionPolicy, opts);
    const score = scores.overallScore;
    const publishStatus = score === null
      ? "pending_review"
      : score >= selectionPolicy.autoPublishScore
        ? "published"
        : score >= selectionPolicy.reviewFloor ? "pending_review" : "draft";
    return { selectionPolicy, sourceTier: a.source.tier, publishStatus, prefilter, scores, writing: null, structure: null };
  }
  const vocabulary = await loadEditorialVocabulary();
  // The structure step needs nothing from the scores: it runs beside them.
  const structure = runStructure(a, opts, vocabulary).then((value) => ({ value }), (error: unknown) => ({ error }));
  try {
    const scores = await runScores(a, selectionPolicy, opts);
    const score = scores.overallScore;
    const publishStatus = score === null
      ? "pending_review"
      : score >= selectionPolicy.autoPublishScore
        ? "published"
        : score >= selectionPolicy.reviewFloor ? "pending_review" : "draft";
    const near = score !== null && (score >= selectionPolicy.autoPublishScore || score > UNDERSTAND_FLOOR);
    const writing = (near ? await runUnderstand(a, opts, vocabulary) : null) ?? (await runSummarize(a, opts, vocabulary));
    const s = await structure;
    if ("error" in s) throw s.error;
    return { selectionPolicy, sourceTier: a.source.tier, publishStatus, prefilter, scores, writing, structure: s.value };
  } finally {
    // A score/writing error or deploy must not let the job finish while a paid structure request
    // still owns a response. It settles and stores its receipt before shutdown can close the DB.
    await structure;
  }
}

/** One judgement from the steps: the selection rule, the reader-facing copy and the structure. */
export function normalizeAnalysis(run: AnalysisRun) {
  const label = run.prefilter.label;
  const titleZh = collapseWhitespace(run.writing?.titleZh ?? "");
  const summaryZh = (run.writing?.summaryZh ?? "").trim();
  // Past the prefilter (PASS or UNKNOWN) an item is relevant, but without a usable Chinese title and
  // summary it cannot be published: it waits.
  const relevance = label === "BLOCK" ? "block" : run.writing && (!titleZh || !summaryZh) ? "unknown" : "pass";
  const score = run.scores?.overallScore ?? null;
  const scoreDimensions = run.scores?.mean ?? null;
  const selected = relevance === "pass" && run.publishStatus === "published" && score !== null &&
    score >= run.selectionPolicy.autoFeatureScore && run.sourceTier !== "EXCLUDE_MP";
  const subjects = run.structure?.subjects ?? [];
  const tags = [...(run.writing?.tags ?? run.structure?.tags ?? [])];
  for (const entityTag of run.structure?.entityTags ?? []) if (!tags.includes(entityTag)) tags.push(entityTag);
  const graphEntities = run.structure?.graphEntities ?? [];
  for (const entity of graphEntities) {
    const tag = `entity:${graphEntityId(entity)}`;
    if (!tags.includes(tag)) tags.push(tag);
  }
  return {
    relevance,
    selected,
    score,
    publishStatus: run.publishStatus,
    scoreDimensions,
    scoreRuns: run.scores?.values ?? [],
    scoreModel: run.scores?.model ?? null,
    scoreRefused: run.scores?.refused ?? false,
    autoPublishScore: run.selectionPolicy.autoPublishScore,
    autoFeatureScore: run.selectionPolicy.autoFeatureScore,
    category: run.structure?.category ?? null,
    tags,
    subjects,
    graphEntities,
    titleZh,
    summaryZh,
    reasonZh: run.writing?.reasonZh ?? null,
    whyItMatters: run.writing?.whyItMatters ?? [],
    fact: run.structure?.fact ?? null,
  };
}

export interface AnalyzeResult {
  analysisId: number | null;
  stale: boolean;
  /** The article page is to be fetched first; nothing was committed. */
  needsBody?: boolean;
  output: ReturnType<typeof normalizeAnalysis> | null;
  receiptIds: number[];
  reused: boolean;
}

/**
 * Analyses the current revision and commits the judgement. A result computed for an older revision
 * is kept for traceability but never overwrites a newer input (stale = true).
 */
export async function analyzeArticle(articleId: string, opts: StepOpts = {}): Promise<AnalyzeResult | null> {
  const input = await loadAnalyzeInput(articleId);
  if (!input) return null;
  // Its page first; extraction queues the analysis again (normally the queue already routed it there).
  if (waitsForPage(input)) return { analysisId: null, stale: false, needsBody: true, output: null, receiptIds: [], reused: true };
  const run = await runAnalysis(input, opts);
  const out = normalizeAnalysis(run);
  const receiptIds = [
    run.prefilter.receiptId, ...(run.scores?.receiptIds ?? []), ...(run.writing?.receiptIds ?? []), ...(run.structure ? [run.structure.receiptId] : []),
  ];
  const w = run.writing;
  const detail = {
    prefilter: { label: run.prefilter.label, reason: run.prefilter.reason },
    scoreRuns: out.scoreRuns, scoreDimensions: out.scoreDimensions, score: out.score, publishStatus: out.publishStatus,
    autoPublishScore: out.autoPublishScore, autoFeatureScore: out.autoFeatureScore, scoreModel: out.scoreModel,
    ...(out.scoreRefused ? { scoreRefused: true } : {}),
    ...(w ? { writer: w.kind, writerModel: w.model, itemType: w.itemType ?? null, authorRole: w.authorRole ?? null } : {}),
    ...(w?.identityGuard?.outcome === "fallback" ? { identityGuard: w.identityGuard } : {}),
    whyItMatters: out.whyItMatters,
    graphEntities: out.graphEntities,
    fact: out.fact,
  };
  const committed = await sql.begin(async (tx) => {
    const [current] = await tx<{ revision: number }[]>`SELECT revision FROM articles WHERE id = ${articleId} FOR UPDATE`;
    const stale = !current || current.revision !== input.revision;
    const [row] = await tx<{ id: number }[]>`
      INSERT INTO analyses (article_id, input_revision, origin, model, prompt_version, receipt_ids, relevance, category, tags,
        subjects, title_zh, summary_zh, reason_zh, score, selected, publish_status, output)
      VALUES (${articleId}, ${input.revision}, 'model', ${w?.model ?? run.prefilter.model}, ${ANALYZE_PROMPT_VERSION}, ${receiptIds},
        ${out.relevance}, ${out.category}, ${out.tags}, ${out.subjects}, ${out.titleZh}, ${out.summaryZh}, ${out.reasonZh},
        ${out.score}, ${out.selected}, ${out.publishStatus}, ${tx.json(detail as never)})
      RETURNING id`;
    for (const id of receiptIds) await completeReceipt(tx, id);
    if (!stale) {
      await tx`UPDATE articles SET processing_state = ${out.relevance === "block" ? "blocked" : "analyzed"}, processing_error = NULL WHERE id = ${articleId}`;
    }
    return { analysisId: row!.id, stale };
  });
  const reused = run.prefilter.reused && (run.scores?.reused ?? true) && (w?.reused ?? true) && (run.structure?.reused ?? true);
  return { analysisId: committed.analysisId, stale: committed.stale, output: out, receiptIds, reused };
}
