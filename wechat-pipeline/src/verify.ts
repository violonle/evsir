// 成稿核查：抽取稿中数字与关键断言，逐项回查证据包/日报原文。
// 纯文本比对，不依赖大模型；结论分三类：有据 / 无据 / 数字对不上（疑似，需人工确认）。

import { extractNumbers } from "./pack.ts";
import { proofreadRules, type ProofreadFinding } from "./article.ts";

export interface VerifyFinding {
  claim: string;
  kind: "number" | "assertion" | "proofread";
  status: "supported" | "unsupported" | "mismatch";
  evidenceIds: string[];
  note: string;
}

export interface VerifyReport {
  findings: VerifyFinding[];
  summary: { total: number; supported: number; unsupported: number; mismatch: number; proofread: number };
}

/** 中文数量词归一化：一万座=10000座、1.3亿次保留阿拉伯数字形态比对 */
const CN_NUM: Record<string, number> = {
  一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
};
function normalizeChineseNumbers(text: string): string {
  return text
    .replace(/([一二两三四五六七八九十])万/g, (_, c) => `${(CN_NUM[c] ?? 1) * 10000}`)
    .replace(/([一二两三四五六七八九十])亿/g, (_, c) => `${CN_NUM[c] ?? 1}亿`)
    .replace(/(\d)千/g, (_, d) => `${Number(d) * 1000}`);
}

function digitForms(num: string): string[] {
  // 10000 / 10,000 / 1万 三种写法互认
  const forms = new Set<string>([num]);
  const n = Number(num);
  if (Number.isFinite(n)) {
    forms.add(n.toLocaleString("en-US"));
    if (n >= 10000 && n % 10000 === 0) forms.add(`${n / 10000}万`);
    if (n >= 100000000 && n % 10000000 === 0) forms.add(`${n / 100000000}亿`);
  }
  return [...forms];
}

interface EvidenceChunk {
  id: string;
  text: string;
}

/** 从证据包 Markdown 切出 [E#] 段落；无编号时整包作为一块（日报原文场景） */
export function splitEvidenceChunks(evidenceText: string): EvidenceChunk[] {
  const parts = evidenceText.split(/(?=^### \[E\d+\])/m).filter((p) => p.trim());
  const chunks: EvidenceChunk[] = [];
  for (const p of parts) {
    const m = p.match(/^### \[(E\d+)\]/m);
    if (m) chunks.push({ id: m[1]!, text: normalizeChineseNumbers(p) });
  }
  if (!chunks.length) chunks.push({ id: "原文", text: normalizeChineseNumbers(evidenceText) });
  return chunks;
}

const ASSERTION_RE = /(达成|宣布|突破|首次|全面|合作|收购|发布|上市|交付|结盟|入场|贯通|覆盖|超过|首超)/;

export function verifyDraft(draftMarkdown: string, evidenceText: string): VerifyReport {
  const draft = normalizeChineseNumbers(draftMarkdown);
  const chunks = splitEvidenceChunks(evidenceText);
  const fullEvidence = chunks.map((c) => c.text).join("\n");
  const evidenceNumbers = extractNumbers(fullEvidence);
  const findings: VerifyFinding[] = [];

  // ---- 数字核查（去重：同值同单位只报一次）----
  const seen = new Set<string>();
  for (const n of extractNumbers(draft)) {
    const key = `${n.num}|${n.unit}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // 年份类数字（2026年）不核查
    if (n.unit === "年" && /^20\d\d$/.test(n.num)) continue;

    // 数字+单位相邻才算命中，避免裸数字（如「3」）在证据中到处误报有据
    const forms = digitForms(n.num).flatMap((f) => [f + n.unit, `${f} ${n.unit}`]);
    const hitChunks = chunks.filter((c) => forms.some((f) => c.text.includes(f)));
    if (hitChunks.length) {
      findings.push({
        claim: n.value,
        kind: "number",
        status: "supported",
        evidenceIds: hitChunks.map((c) => c.id),
        note: `稿中语境：…${n.context}…`,
      });
      continue;
    }
    // 同单位有不同数值 → 疑似对不上
    const sameUnit = evidenceNumbers.filter((e) => e.unit === n.unit && e.num !== n.num);
    if (sameUnit.length) {
      const examples = [...new Set(sameUnit.map((e) => e.value))].slice(0, 4).join("、");
      findings.push({
        claim: n.value,
        kind: "number",
        status: "mismatch",
        evidenceIds: [],
        note: `证据中无此数值；同单位（${n.unit}）的证据数值有：${examples}。稿中语境：…${n.context}…`,
      });
    } else {
      findings.push({
        claim: n.value,
        kind: "number",
        status: "unsupported",
        evidenceIds: [],
        note: `证据包中未找到该数字。稿中语境：…${n.context}…`,
      });
    }
  }

  // ---- 关键断言核查：含强断言动词的句子，关键实体词须在证据中出现 ----
  const sentences = draft
    .replace(/^#.*$/gm, "")
    .split(/[。！？\n]/)
    .map((s) => s.replace(/\*\*/g, "").trim())
    .filter((s) => s.length >= 12 && ASSERTION_RE.test(s));
  const seenSent = new Set<string>();
  for (const s of sentences.slice(0, 30)) {
    if (seenSent.has(s)) continue;
    seenSent.add(s);
    // 取句中 2~4 字中文词组与英文专名作为锚点，与证据比对覆盖率
    const anchors = [...new Set([...(s.match(/[A-Za-z][A-Za-z0-9]{2,}/g) ?? []), ...(s.match(/[\u4e00-\u9fa5]{2,4}/g) ?? [])])];
    if (!anchors.length) continue;
    const hit = anchors.filter((a) => fullEvidence.includes(a));
    const coverage = hit.length / anchors.length;
    const hitChunks = chunks.filter((c) => hit.some((a) => c.text.includes(a))).map((c) => c.id);
    findings.push({
      claim: s.length > 70 ? s.slice(0, 70) + "…" : s,
      kind: "assertion",
      status: coverage >= 0.3 ? "supported" : "unsupported",
      evidenceIds: [...new Set(hitChunks)].slice(0, 4),
      note: `锚点词覆盖率 ${Math.round(coverage * 100)}%（${hit.length}/${anchors.length}）`,
    });
  }

  // ---- 通读校对（规则层）：错字/病句/残留编号/内部术语 ----
  for (const pf of proofreadRules(draftMarkdown)) {
    findings.push({ claim: pf.claim, kind: "proofread", status: "mismatch", evidenceIds: [], note: pf.note });
  }

  const summary = {
    total: findings.length,
    supported: findings.filter((f) => f.status === "supported").length,
    unsupported: findings.filter((f) => f.status === "unsupported").length,
    mismatch: findings.filter((f) => f.status === "mismatch" && f.kind !== "proofread").length,
    proofread: findings.filter((f) => f.kind === "proofread").length,
  };
  return { findings, summary };
}

/** 合并模型通读结果（有 key 时可选调用），去重后重算汇总 */
export function mergeProofreadFindings(report: VerifyReport, extra: ProofreadFinding[]): VerifyReport {
  const seen = new Set(report.findings.filter((f) => f.kind === "proofread").map((f) => f.claim));
  const findings = [...report.findings];
  for (const pf of extra) {
    if (seen.has(pf.claim)) continue;
    seen.add(pf.claim);
    findings.push({ claim: pf.claim, kind: "proofread", status: "mismatch", evidenceIds: [], note: pf.note });
  }
  return {
    findings,
    summary: {
      total: findings.length,
      supported: findings.filter((f) => f.status === "supported").length,
      unsupported: findings.filter((f) => f.status === "unsupported").length,
      mismatch: findings.filter((f) => f.status === "mismatch" && f.kind !== "proofread").length,
      proofread: findings.filter((f) => f.kind === "proofread").length,
    },
  };
}

export function formatVerifyMarkdown(report: VerifyReport, draftName: string): string {
  const { findings, summary } = report;
  const lines: string[] = [
    `# 成稿核查报告：${draftName}`,
    ``,
    `- 核查项 ${summary.total}：✅ 有据 ${summary.supported}｜⚠️ 数字对不上 ${summary.mismatch}｜❌ 无据 ${summary.unsupported}｜✏️ 通读校对 ${summary.proofread ?? 0}`,
    `- 口径：纯文本回查证据包；「对不上/无据」为疑似标记，主理人改稿时逐项确认，不自动改稿。`,
    ``,
  ];
  const section = (title: string, status: VerifyFinding["status"]) => {
    const items = findings.filter((f) => f.status === status);
    if (!items.length) return;
    lines.push(`## ${title}（${items.length}）`, ``);
    for (const f of items) {
      const ev = f.evidenceIds.length ? ` [${f.evidenceIds.join("][")}]` : "";
      lines.push(`- ${f.kind === "number" ? "数字" : "断言"}：${f.claim}${ev}`);
      lines.push(`  - ${f.note}`);
    }
    lines.push(``);
  };
  section("❌ 无据（证据包里找不到）", "unsupported");
  // 数字对不上只列数字/断言，通读校对单独成节
  const mismatchItems = findings.filter((f) => f.status === "mismatch" && f.kind !== "proofread");
  if (mismatchItems.length) {
    lines.push(`## ⚠️ 数字对不上（同单位有不同数值）（${mismatchItems.length}）`, ``);
    for (const f of mismatchItems) {
      lines.push(`- ${f.kind === "number" ? "数字" : "断言"}：${f.claim}`);
      lines.push(`  - ${f.note}`);
    }
    lines.push(``);
  }
  const proofItems = findings.filter((f) => f.kind === "proofread");
  if (proofItems.length) {
    lines.push(`## ✏️ 通读校对（错字/病句/残留编号/内部术语）（${proofItems.length}）`, ``);
    for (const f of proofItems) {
      lines.push(`- ${f.claim}`);
      lines.push(`  - ${f.note}`);
    }
    lines.push(``);
  }
  section("✅ 有据", "supported");
  return lines.join("\n");
}
