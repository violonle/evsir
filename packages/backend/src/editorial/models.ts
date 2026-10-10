// Model per capability: the provider/model catalog is admin-managed; capability switches are
// separately stored in settings and audited. A switch only affects future work, never old results.
import { sql } from "../db.ts";
import { getRuntimeModel, listRuntimeModels } from "../providers/model-catalog.ts";

export interface Capability {
  label: string;
  default: string;
  /** Receipt purposes this capability produces (for the admin statistics). */
  purposes: string[];
  vision?: boolean;
}

export const CAPABILITIES = {
  prefilter: { label: "精选预筛（是否属于这个行业，宽召回）", default: "default", purposes: ["prefilter_article"] },
  score: { label: "精选评分（两次独立 EVSir 四维评分）", default: "default", purposes: ["score_article"] },
  understand: { label: "内容理解（入选和接近入选的标题、摘要、推荐理由、标签，能看图时看首图）", default: "default", purposes: ["understand_article"] },
  summarize: { label: "标题摘要（其余文章的中文标题与摘要）", default: "default", purposes: ["summarize_article"] },
  structure: { label: "结构抽取（分类、标签、主体公司、产品、技术、人物与事件，不写读者文字）", default: "default", purposes: ["structure_article"] },
  group: { label: "事件归组（新报道与候选事实的关系：同一次发生、同一事件的进展、无关；被同一篇报道连起来的两个事件是否同一事件）", default: "default", purposes: ["group_article", "group_signal", "group_story"] },
  groupReview: { label: "归组复核（相似度不高的合并、两个事件的合并，写入前再读一遍；最好换一家模型）", default: "default", purposes: ["group_review", "group_story_review"] },
  digest: { label: "事件综述", default: "default", purposes: ["story_digest"] },
  report: { label: "日报、周报、月报、趋势报告", default: "default", purposes: ["report_lead", "report_daily", "report_weekly", "report_monthly", "report_trend"] },
  translate: { label: "精选全文翻译（含引用帖）", default: "default", purposes: ["translate_body", "translate_quoted"] },
  monitor: { label: "Codex 重置公告识别", default: "default", purposes: ["monitor.recognize", "monitor.context"] },
} satisfies Record<string, Capability>;

export type CapabilityKey = keyof typeof CAPABILITIES;

const TEST_CAPABILITY_ENV: Record<CapabilityKey, string> = {
  prefilter: "PREFILTER_MODEL",
  score: "SCORE_MODEL",
  understand: "UNDERSTAND_MODEL",
  summarize: "SUMMARIZE_MODEL",
  structure: "STRUCTURE_MODEL",
  group: "GROUP_MODEL",
  groupReview: "GROUP_REVIEW_MODEL",
  digest: "DIGEST_MODEL",
  report: "REPORT_MODEL",
  translate: "TRANSLATE_MODEL",
  monitor: "MONITOR_MODEL",
};

let cache: { at: number; overrides: Record<string, string> } | null = null;

async function overrides(): Promise<Record<string, string>> {
  if (cache && Date.now() - cache.at < 60_000) return cache.overrides;
  const [rows, catalog] = await Promise.all([
    sql<{ key: string; value: { model?: string } }[]>`SELECT key, value FROM settings WHERE key LIKE 'models.%'`,
    listRuntimeModels(),
  ]);
  const valid = new Set(catalog.map((model) => model.key));
  const map: Record<string, string> = {};
  for (const r of rows) if (r.value?.model && valid.has(r.value.model)) map[r.key.slice("models.".length)] = r.value.model;
  cache = { at: Date.now(), overrides: map };
  return map;
}

export function invalidateModelCache() {
  cache = null;
}

/** The model a capability uses now: admin switch, else its registered default model ID. */
export async function modelFor(capability: CapabilityKey): Promise<string> {
  const c: Capability = CAPABILITIES[capability];
  const testChoice = process.env.AI_HOT_MODEL_TEST_ENV === "1" ? process.env[TEST_CAPABILITY_ENV[capability]] : undefined;
  const chosen = testChoice ?? (await overrides())[capability] ?? c.default;
  return (await getRuntimeModel(chosen)) ? chosen : c.default;
}

/** Where the current choice comes from, for the admin page. */
export async function modelSources(): Promise<Record<string, { model: string; source: "admin" | "default" }>> {
  const o = await overrides();
  const out: Record<string, { model: string; source: "admin" | "default" }> = {};
  for (const [key, c] of Object.entries(CAPABILITIES) as Array<[string, Capability]>) {
    if (o[key]) out[key] = { model: o[key]!, source: "admin" };
    else out[key] = { model: c.default, source: "default" };
  }
  return out;
}
