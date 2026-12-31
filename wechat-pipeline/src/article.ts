// 文章篇幅校验与补写 + 读者面清洗（零证据编号）+ 通读校对规则层
// 证据编号 [E#] 是内部核查标记：结构化提炼与核查报告保留，正文预览/通栏 HTML/导出一律清洗。

import type { EvidencePackV2} from "./pack.ts";

export const TARGET_MIN_WORDS = 1800;
export const TARGET_MAX_WORDS = 2500;

/** 内部术语 → 读者面表述（正文里出现即替换，核查报告另行标出） */
export const INTERNAL_TERMS: Record<string, string> = {
证据包: "EVSir 追踪数据",
证据编号: "信源出处",
交叉分: "综合信号强度",
命中标签: "信号类型",
反差候选: "信源口径差异",
结构化提炼: "信号梳理",
选题推荐单: "EVSir 信号监测",
同事件合并: "多信源对照",
};

/** 从 Markdown 提取正文（去掉备选标题、结构化提炼、标题行、内部标注注释） */
export function extractBodyMarkdown(markdown: string): string {
let md = normalizeTitle(markdown).replace(/<!--[\s\S]*?-->/g, "");
// 去掉结构化提炼段（内部拼图，不进正文）：从该标题到下一个 ## 或 # 标题
md = md.replace(/^##\s*结构化提炼[\s\S]*?(?=^#{1,2}\s|$(?![\s\S]))/m, "");
const lines = md.split(/\r?\n/);
const body: string[] = [];
let inCandidates = false;
let titleSeen = false;
for (const line of lines) {
const t = line.trim();
if (/^##\s*备选.*标题/.test(t)) {
inCandidates = true;
continue;
}
if (/^#\s+/.test(t) &&!titleSeen) {
inCandidates = false;
titleSeen = true;
continue; // 标题行不计入正文字数
}
if (inCandidates) continue;
body.push(line);
}
return body.join("\n").trim();
}

/** 正文字数：去 Markdown 标记/链接/图片/表格分隔后数非空白字符 */
export function countArticleWords(markdown: string): number {
const body = extractBodyMarkdown(markdown)
.replace(/!\[[^\]]*\]\([^)]*\)/g, "") // 图片不计字数
.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
.replace(/^\*?图源：.*$/gm, "") // 图源标注不计
.replace(/^数据来源：.*$/gm, "")
.replace(/[#>*`_~|-]/g, "")
.replace(/\s+/g, "");
return body.length;
}

export interface LengthAssessment {
words: number;
targetMin: number;
targetMax: number;
enough: boolean;
/** 证据撑不满时缺什么（给主理人看的内部标注） */
missing: string[];
}

/** 评估篇幅与证据容量：证据太少/时间线太短/数据太少时，硬凑只会注水，须标注缺口 */
export function assessLength(markdown: string, pack?: EvidencePackV2 | null): LengthAssessment {
const words = countArticleWords(markdown);
const missing: string[] = [];
if (pack) {
if (pack.evidence.length < 8) missing.push(`可用证据仅 ${pack.evidence.length} 条（深度稿建议 ≥8 条）`);
if (pack.timeline.length < 4) missing.push(`30 天时间线仅 ${pack.timeline.length} 个节点，脉络展开空间不足`);
if (pack.keyNumbers.length < 6) missing.push(`关键数据仅 ${pack.keyNumbers.length} 项，对比表与算账段落缺料`);
if (!pack.contrasts.length) missing.push("无多信源口径反差，反差对照段只能靠立场差异");
const summaryChars = pack.evidence.reduce((a, e) => a + (e.summary?.length?? 0), 0);
if (summaryChars < 2400) missing.push(`证据摘要总长仅约 ${summaryChars} 字，事实密度不足以支撑 ${TARGET_MIN_WORDS} 字`);
}
return {
words,
targetMin: TARGET_MIN_WORDS,
targetMax: TARGET_MAX_WORDS,
enough: words >= TARGET_MIN_WORDS,
missing,
};
}

/** 稿中已用到的证据编号（结构化提炼里的标记 + 正文残留标记） */
export function usedEvidenceIds(markdown: string): Set<string> {
return new Set([...String(markdown?? "").matchAll(/\[(E\d+)\]/g)].map((m) => m[1]!));
}

/** 未用证据子集的 Markdown（补写只许用这些展开，避免重复已写事实） */
export function unusedEvidenceMarkdown(pack: EvidencePackV2, markdown: string): { md: string; unusedIds: string[]} {
const used = usedEvidenceIds(markdown);
const unused = pack.evidence.filter((e) =>!used.has(e.id));
const lines = unused.map((e) => {
const src = e.sources.map((s) => `${s.name} ${s.date}`).join("；");
return `### [${e.id}] ${e.title}\n- 信源：${src}${e.summary? `\n- 摘要：${e.summary}`: ""}${e.reason? `\n- 为何重要：${e.reason}`: ""}`;
});
const nums = pack.keyNumbers.filter((n) =>!used.has(n.evidenceId));
if (nums.length) {
lines.push(`关键数据（未用）：${nums.map((n) => `${n.value}（${n.context}）[${n.evidenceId}]`).join("；")}`);
}
const tl = pack.timeline.filter((t) => t.evidenceId &&!used.has(t.evidenceId));
if (tl.length) {
lines.push(`时间线节点（未用）：${tl.map((t) => `${t.date} ${t.title}`).join("；")}`);
}
return { md: lines.join("\n\n"), unusedIds: unused.map((e) => e.id)};
}

export function buildExpansionPrompt(opts: {
topic: string;
thesis?: string;
currentWords: number;
articleMarkdown: string;
unusedEvidenceMd: string;
}): { system: string; user: string} {
const need = Math.max(300, TARGET_MIN_WORDS - opts.currentWords + 200);
return {
system:
"你是 EVSir（evsir.vip）的首席汽车产业情报分析师，正在给一篇已成稿但篇幅不足的公众号文章补写小节。只许用给定未用证据展开，严禁注水、重复已写事实、编造数字。",
user: [
`主题：${opts.topic}${opts.thesis? `\n主理人核心主张：${opts.thesis}`: ""}`,
`现稿正文约 ${opts.currentWords} 字，目标 ${TARGET_MIN_WORDS}–${TARGET_MAX_WORDS} 字，请补写约 ${need} 字。`,
``,
``,
`1. 只输出补写小节本身：一个「## 小标题」+ 正文段落，不要重写全文，不要输出标题候选，不要解释。`,
`2. 内容只能来自下方未用证据：逐节点写清因果、多信源口径/立场反差对照、关键数据落到具体事件算账。已写过的事实不许换说法重复。`,
`3. 正文禁止出现 [E数字] 证据编号与「证据包、交叉分」等内部术语；引用事实时行文自然交代来源（如「据《XX》报道」「EVSir 近30天追踪显示」）。`,
`4. 禁止「首先、其次、综上所述、值得注意的是、不难看出」等套话；每段 2~3 句话。`,
`5. 补写小节要能自然插入现稿结尾互动提问之前，与现稿主张呼应。`,
``,
`================ 未用证据开始 ================`,
opts.unusedEvidenceMd || "（无未用证据）",
`================ 未用证据结束 ================`,
``,
`================ 现稿开始（仅供衔接，勿重复其中事实） ================`,
opts.articleMarkdown,
`================ 现稿结束 ================`,
].join("\n"),
};
}

/** 把补写小节插入结尾互动提问/站队段之前；找不到则附在文末 */
export function insertExpansion(markdown: string, expansion: string): string {
const exp = expansion.trim();
if (!exp) return markdown;
const lines = markdown.split(/\r?\n/);
// 从后往前找互动提问段（含问号且靠后）或「评论区」段
for (let i = lines.length - 1; i >= 0; i--) {
const t = lines[i]!.trim();
if (t && (/评论区|站队|你怎么看|你站哪/.test(t) || (/[？?]$/.test(t) && t.length < 120))) {
// 退到该段落起始行
let start = i;
while (start > 0 && lines[start - 1]!.trim()) start--;
return [...lines.slice(0, start), exp, "",...lines.slice(start)].join("\n");
}
}
return `${markdown.trim()}\n\n${exp}\n`;
}

export interface EnsureLengthResult {
content: string;
wordsBefore: number;
wordsAfter: number;
expanded: boolean;
/** 仍不足时的内部标注（证据不足以支撑目标篇幅 + 缺什么），足够时为空 */
shortfallNote: string;
}

/**
* 生成后字数校验：不足 1800 自动用未用证据补写一轮；仍不足则标注缺口，不硬凑。
* callModel 由调用方注入（便于单测构造文本）；cards 栏目不适用，由调用方跳过。
*/
export async function ensureArticleLength(opts: {
content: string;
topic: string;
thesis?: string;
pack?: EvidencePackV2 | null;
evidenceMarkdown?: string;
callModel: (messages: Array<{ role: "system" | "user"; content: string}>) => Promise<string>;
}): Promise<EnsureLengthResult> {
const before = assessLength(opts.content, opts.pack);
if (before.enough) {
return { content: opts.content, wordsBefore: before.words, wordsAfter: before.words, expanded: false, shortfallNote: ""};
}

let content = opts.content;
let expanded = false;
const unused = opts.pack
? unusedEvidenceMarkdown(opts.pack, opts.content)
: { md: opts.evidenceMarkdown?? "", unusedIds: [] as string[]};
if (unused.md.trim()) {
const prompt = buildExpansionPrompt({
topic: opts.topic,
thesis: opts.thesis,
currentWords: before.words,
articleMarkdown: extractBodyMarkdown(opts.content),
unusedEvidenceMd: unused.md,
});
const expansion = await opts.callModel([
{ role: "system", content: prompt.system},
{ role: "user", content: prompt.user},
]);
if (expansion.trim()) {
content = insertExpansion(content, expansion);
expanded = true;
}
}

const after = assessLength(content, opts.pack);
let shortfallNote = "";
if (!after.enough) {
const missing = after.missing.length? after.missing.join("；"): "未用证据已展开仍不足，建议换选题或等更多报道沉淀";
shortfallNote = `证据不足以支撑目标篇幅：正文约 ${after.words} 字（目标 ${TARGET_MIN_WORDS}–${TARGET_MAX_WORDS} 字）。缺口：${missing}。`;
// 内部标注以 HTML 注释写入稿件文件，读者面清洗会剥离，不进正文
content = `${content.trim()}\n\n<!-- 内部标注：${shortfallNote} -->\n`;
}
return { content, wordsBefore: before.words, wordsAfter: after.words, expanded, shortfallNote};
}

/** 证据编号 → 首个信源名（清洗时转自然来源表述） */
export function evidenceSourceMap(pack?: EvidencePackV2 | null): Record<string, string> {
const map: Record<string, string> = {};
for (const e of pack?.evidence?? []) {
const name = e.sources.find((s) => s.name && s.name!== "未知信源")?.name;
if (name) map[e.id] = name;
}
return map;
}

/** 从证据包 Markdown 解析编号→信源名（存量旧稿只有.md 证据包时用） */
export function evidenceSourceMapFromMarkdown(packMarkdown: string): Record<string, string> {
const map: Record<string, string> = {};
for (const part of String(packMarkdown?? "").split(/(?=^### \[E\d+\])/m)) {
const id = part.match(/^### \[(E\d+)\]/m)?.[1];
if (!id) continue;
const srcLine = part.match(/^- 信源：(.+)$/m)?.[1]?? "";
const name = srcLine.split(/[；;]/)[0]?.trim().replace(/\s+\d{4}-\d{2}-\d{2}.*$/, "").trim();
if (name && name!== "未知信源") map[id] = name;
}
return map;
}

export function packSourceNames(pack?: EvidencePackV2 | null): string[] {
const names = new Set<string>();
for (const e of pack?.evidence?? []) {
for (const s of e.sources) if (s.name && s.name!== "未知信源") names.add(s.name);
}
return [...names];
}

/**
* 读者面清洗：残留 [E#] 转自然来源表述（同编号首次出现且句中无归因时）或去除；
* 内部术语替换；剥离结构化提炼与内部标注注释；文末附数据来源清单。
* keepStructure=true 时保留备选标题与一级标题（编辑器打开存量稿用）。
*/
export function cleanReaderMarkdown(
markdown: string,
opts: { sourceMap?: Record<string, string>; sourceNames?: string[]; keepStructure?: boolean} = {},
): string {
let md = normalizeTitle(markdown).replace(/<!--[\s\S]*?-->/g, "");
md = md.replace(/^##\s*结构化提炼[\s\S]*?(?=^#{1,2}\s|$(?![\s\S]))/m, "");

const attributed = new Set<string>();
md = md.replace(/\s*\[(E\d+)\]/g, (whole, id: string, offset: number, full: string) => {
const name = opts.sourceMap?.[id];
if (!name || attributed.has(id)) return "";
// 句中已有归因（据/报道/显示/监测）就只去编号，不重复加
const sentenceStart = Math.max(full.lastIndexOf("。", offset), full.lastIndexOf("\n", offset));
const before = full.slice(sentenceStart + 1, offset);
if (/据|报道|显示|监测|图谱|追踪/.test(before)) return "";
attributed.add(id);
return `（据${name}报道）`;
});
// 连续多个归因括号合并去重
md = md.replace(/（据([^）]+)报道）（据\1报道）/g, "（据$1报道）");

for (const [term, replacement] of Object.entries(INTERNAL_TERMS)) {
md = md.split(term).join(replacement);
}

md = md.replace(/\n{3,}/g, "\n\n").trim() + "\n";

const names = (opts.sourceNames?? []).filter(Boolean);
if (names.length &&!md.includes("数据来源：EVSir")) {
md += `\n数据来源：EVSir（evsir.vip）及所引信源：${names.join("、")}。\n`;
}
return md;
}

/** 通读校对规则层：明显错字/不通顺句/残留编号/内部术语（无 key 也可跑） */
export interface ProofreadFinding {
claim: string;
note: string;
}

const SUSPECT_TYPOS: Array<{ pattern: RegExp; note: string}> = [
{ pattern: /线电/g, note: "疑似错字：「线电」可能应为「纯电」（如「纯电的未来是换电」），请人工确认"},
{ pattern: /换电站站|充电桩桩/g, note: "疑似叠字，请人工确认"},
{ pattern: /的的|了了|是是|在在|和和|与与|把把|被被/g, note: "疑似重复虚词，句子可能不通顺"},
{ pattern: /，。|。，|；。|：。/g, note: "标点连用错误"},
{ pattern: /[，。；：！？]{2,}/g, note: "标点重复"},
];

export function proofreadRules(markdown: string): ProofreadFinding[] {
const body = extractBodyMarkdown(markdown);
const findings: ProofreadFinding[] = [];

const residual = [...new Set([...body.matchAll(/\[(E\d+)\]/g)].map((m) => m[1]!))];
if (residual.length) {
findings.push({
claim: `正文残留证据编号 ${residual.map((i) => `[${i}]`).join("")}`,
note: "读者面不应出现编号，预览/复制时已自动清洗；建议回改原稿行文归因",
});
}
for (const term of Object.keys(INTERNAL_TERMS)) {
if (body.includes(term)) {
findings.push({ claim: `正文出现内部术语「${term}」`, note: `读者面应改为「${INTERNAL_TERMS[term]}」或删去`});
}
}
for (const { pattern, note} of SUSPECT_TYPOS) {
for (const m of body.matchAll(new RegExp(pattern.source, "g"))) {
const idx = m.index?? 0;
const context = body.slice(Math.max(0, idx - 16), idx + m[0].length + 16).replace(/\s+/g, "");
findings.push({ claim: `…${context}…`, note});
}
}
// 引号/括号不配平（按段检查）
for (const para of body.split(/\n{2,}/)) {
const open = (para.match(/[“「（]/g)?? []).length;
const close = (para.match(/[”」）]/g)?? []).length;
if (open!== close && para.trim().length > 20) {
findings.push({
claim: para.trim().slice(0, 60) + (para.trim().length > 60? "…": ""),
note: `引号/括号不配平（开 ${open} / 闭 ${close}），请人工确认`,
});
}
}
// 超长句：手机端难读，也常是缺标点导致的不通顺
for (const s of body.replace(/\n/g, "").split(/[。！？]/)) {
const t = s.replace(/[#>*`|-]/g, "").trim();
if (t.length > 130) {
findings.push({ claim: t.slice(0, 70) + "…", note: `单句 ${t.length} 字过长，疑似缺标点或不通顺，建议拆句`});
}
}
return findings.slice(0, 30);
}

/** 模型通读 Prompt（有 key 时可选）：只报问题不改稿 */
export function buildProofreadPrompt(markdown: string): { system: string; user: string} {
return {
system: "你是中文校对编辑，只找明显错字、病句、不通顺处，不润色、不改风格、不补充事实。",
user: [
"通读下方公众号文章正文，逐条列出明显错字、病句、不通顺句。格式：每行一条「原文片段 → 问题说明（建议改法）」。没有问题只输出「无」。不要输出其他内容。",
"",
extractBodyMarkdown(markdown),
].join("\n"),
};
}

export function parseProofreadResponse(text: string): ProofreadFinding[] {
const t = String(text?? "").trim();
if (!t || t === "无" || t.startsWith("无。")) return [];
return t
.split(/\r?\n/)
.map((l) => l.replace(/^[-*\d.\s]+/, "").trim())
.filter((l) => l.length >= 4)
.slice(0, 20)
.map((l) => {
const [claim,...rest] = l.split(/→|->/);
return { claim: (claim?? l).trim(), note: rest.join("→").trim() || "模型通读标记，请人工确认"};
});
}

// 兼容旧稿将标题另起一行的格式。
export function normalizeTitle(markdown: string): string {
  return String(markdown ?? "").replace(/^#[ \t]+最终推荐标题[ \t]*\r?\n\s*([^#\s].*)$/m,
    (_, title: string) => "# " + title.replace(/\*\*/g, "").trim());
}
