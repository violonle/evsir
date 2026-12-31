// 自动工作流层：五栏目发布周期 + 今日待发队列 + 多渠道版本
// 只做排期与状态管理，不自动生成、不自动发布：到期未做标逾期保留，
// 生成由主理人在队列里点选话题后一键触发，公众号只到复制就绪 + 标记已发布。

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cleanReaderMarkdown, extractBodyMarkdown } from "./article.ts";

export type WorkflowColumn = "brief" | "signal" | "graph" | "digest" | "cards";

export const WORKFLOW_COLUMNS: WorkflowColumn[] = ["brief", "signal", "graph", "digest", "cards"];

export const COLUMN_LABELS: Record<WorkflowColumn, string> = {
  brief: "日报简报",
  signal: "产业研究",
  graph: "图谱拆局",
  digest: "周期信号榜",
  cards: "小绿书图文卡片",
};

export interface ColumnSchedule {
  kind: "interval" | "weekly";
  /** interval：每 N 天一发 */
  everyDays?: number;
  /** interval：锚点日 YYYY-MM-DD（该日到期，之后每 N 天） */
  anchor?: string;
  /** weekly：每周几发（1=周一 … 7=周日） */
  weekday?: number;
}

export interface WorkflowConfig {
  /** 工作流启用日：此前日期不产生逾期项 */
  startDate: string;
  columns: Record<WorkflowColumn, ColumnSchedule>;
}

export const DEFAULT_WORKFLOW_CONFIG: WorkflowConfig = {
  startDate: "2026-12-13",
  columns: {
    brief: { kind: "interval", everyDays: 1, anchor: "2026-12-13" },
    signal: { kind: "interval", everyDays: 2, anchor: "2026-12-13" },
    graph: { kind: "interval", everyDays: 3, anchor: "2026-12-14" },
    digest: { kind: "weekly", weekday: 1 },
    cards: { kind: "interval", everyDays: 1, anchor: "2026-12-13" },
  },
};

export type QueueStatus = "待选话题" | "已生成待确认" | "可发布" | "已发布";

export interface QueueEntry {
  date: string; // 周期日期 YYYY-MM-DD
  column: WorkflowColumn;
  status: QueueStatus;
  topic?: string;
  thesis?: string;
  filename?: string; // 稿件箱文件名（output/ 下 .md）
  cardFilename?: string; // 小绿书品牌图卡 HTML
  updatedAt?: string;
}

export interface WorkflowState {
  entries: QueueEntry[];
}

/* ---------------- 日期（Asia/Shanghai） ---------------- */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateStr(s: unknown): s is string {
  return typeof s === "string" && DATE_RE.test(s);
}

/** Asia/Shanghai 今天的日期 YYYY-MM-DD */
export function shanghaiToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function toUtcNoon(dateStr: string): Date {
  return new Date(`${dateStr}T12:00:00Z`);
}

export function addDays(dateStr: string, days: number): string {
  const d = toUtcNoon(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** a - b 的天数差 */
export function diffDays(a: string, b: string): number {
  return Math.round((toUtcNoon(a).getTime() - toUtcNoon(b).getTime()) / 86_400_000);
}

/** 1=周一 … 7=周日 */
export function weekdayOf(dateStr: string): number {
  const day = toUtcNoon(dateStr).getUTCDay(); // 0=周日
  return day === 0 ? 7 : day;
}

const WEEKDAY_LABELS = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];
export function weekdayLabel(dateStr: string): string {
  return WEEKDAY_LABELS[weekdayOf(dateStr)] ?? "";
}

/* ---------------- 周期判定 ---------------- */

export function isDue(schedule: ColumnSchedule, dateStr: string): boolean {
  if (schedule.kind === "weekly") {
    return weekdayOf(dateStr) === (schedule.weekday ?? 1);
  }
  const every = Math.max(1, Math.floor(schedule.everyDays ?? 1));
  const anchor = isDateStr(schedule.anchor) ? schedule.anchor : DEFAULT_WORKFLOW_CONFIG.startDate;
  const diff = diffDays(dateStr, anchor);
  // 锚点之前按同一节奏往前推（便于查历史排期），取模判定
  return ((diff % every) + every) % every === 0;
}

export function describeSchedule(schedule: ColumnSchedule): string {
  if (schedule.kind === "weekly") return `${WEEKDAY_LABELS[schedule.weekday ?? 1] ?? "周一"}一发（每周一次）`;
  const every = Math.max(1, Math.floor(schedule.everyDays ?? 1));
  if (every === 1) return "每天一发";
  return `每 ${every} 天一发（锚点 ${schedule.anchor ?? "-"}）`;
}

export function dueColumnsOn(config: WorkflowConfig, dateStr: string): WorkflowColumn[] {
  return WORKFLOW_COLUMNS.filter((col) => isDue(config.columns[col], dateStr));
}

/* ---------------- 配置与状态持久化（output/ 下 JSON，重启不丢） ---------------- */

export function workflowConfigPath(outputDir: string): string {
  return path.join(outputDir, "workflow-config.json");
}

export function workflowStatePath(outputDir: string): string {
  return path.join(outputDir, "workflow-state.json");
}

function sanitizeSchedule(raw: any, fallback: ColumnSchedule): ColumnSchedule {
  if (!raw || typeof raw !== "object") return { ...fallback };
  if (raw.kind === "weekly") {
    const weekday = Math.min(7, Math.max(1, Math.floor(Number(raw.weekday) || fallback.weekday || 1)));
    return { kind: "weekly", weekday };
  }
  const everyDays = Math.min(30, Math.max(1, Math.floor(Number(raw.everyDays) || fallback.everyDays || 1)));
  const anchor = isDateStr(raw.anchor) ? raw.anchor : fallback.anchor ?? DEFAULT_WORKFLOW_CONFIG.startDate;
  return { kind: "interval", everyDays, anchor };
}

export function readWorkflowConfig(outputDir: string): WorkflowConfig {
  const fallback = structuredClone(DEFAULT_WORKFLOW_CONFIG);
  try {
    const p = workflowConfigPath(outputDir);
    if (!existsSync(p)) return fallback;
    const raw = JSON.parse(readFileSync(p, "utf8"));
    const columns = {} as Record<WorkflowColumn, ColumnSchedule>;
    for (const col of WORKFLOW_COLUMNS) {
      columns[col] = sanitizeSchedule(raw?.columns?.[col], fallback.columns[col]);
    }
    return {
      startDate: isDateStr(raw?.startDate) ? raw.startDate : fallback.startDate,
      columns,
    };
  } catch {
    return fallback;
  }
}

export function saveWorkflowConfig(outputDir: string, config: WorkflowConfig): WorkflowConfig {
  const clean: WorkflowConfig = {
    startDate: isDateStr(config.startDate) ? config.startDate : DEFAULT_WORKFLOW_CONFIG.startDate,
    columns: Object.fromEntries(
      WORKFLOW_COLUMNS.map((col) => [col, sanitizeSchedule(config.columns?.[col], DEFAULT_WORKFLOW_CONFIG.columns[col])]),
    ) as Record<WorkflowColumn, ColumnSchedule>,
  };
  writeFileSync(workflowConfigPath(outputDir), JSON.stringify(clean, null, 2), "utf8");
  return clean;
}

export function readWorkflowState(outputDir: string): WorkflowState {
  try {
    const p = workflowStatePath(outputDir);
    if (!existsSync(p)) return { entries: [] };
    const raw = JSON.parse(readFileSync(p, "utf8"));
    const entries = (Array.isArray(raw?.entries) ? raw.entries : []).filter(
      (e: any) => isDateStr(e?.date) && WORKFLOW_COLUMNS.includes(e?.column),
    ) as QueueEntry[];
    return { entries };
  } catch {
    return { entries: [] };
  }
}

export function saveWorkflowState(outputDir: string, state: WorkflowState): void {
  writeFileSync(workflowStatePath(outputDir), JSON.stringify(state, null, 2), "utf8");
}

export function upsertQueueEntry(
  outputDir: string,
  patch: { date: string; column: WorkflowColumn } & Partial<QueueEntry>,
): QueueEntry {
  const state = readWorkflowState(outputDir);
  const idx = state.entries.findIndex((e) => e.date === patch.date && e.column === patch.column);
  const next: QueueEntry = {
    status: "待选话题",
    ...(idx >= 0 ? state.entries[idx] : {}),
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  if (idx >= 0) state.entries[idx] = next;
  else state.entries.push(next);
  saveWorkflowState(outputDir, state);
  return next;
}

/* ---------------- 队列计算 ---------------- */

export interface QueueItem {
  date: string; // 周期日期（逾期项为原到期日）
  column: WorkflowColumn;
  label: string;
  scheduleDesc: string;
  status: QueueStatus;
  overdue: boolean;
  topic?: string;
  thesis?: string;
  filename?: string;
  cardFilename?: string;
  /** 该栏目上次标记已发布的周期日期 */
  lastPublishedDate: string | null;
}

function lastPublishedDate(state: WorkflowState, column: WorkflowColumn): string | null {
  const dates = state.entries
    .filter((e) => e.column === column && e.status === "已发布")
    .map((e) => e.date)
    .sort();
  return dates.length ? dates[dates.length - 1]! : null;
}

/**
 * 某日待发队列：当日到期栏目 + 此前到期未完成（逾期保留，不自动跳过）。
 * 逾期回溯窗口默认 14 天，且不早于工作流启用日。
 */
export function queueForDate(
  config: WorkflowConfig,
  state: WorkflowState,
  dateStr: string,
  opts: { overdueLookbackDays?: number } = {},
): QueueItem[] {
  const lookback = opts.overdueLookbackDays ?? 14;
  const entryByKey = new Map(state.entries.map((e) => [`${e.date}|${e.column}`, e]));
  const items: QueueItem[] = [];

  const push = (date: string, column: WorkflowColumn, overdue: boolean) => {
    const entry = entryByKey.get(`${date}|${column}`);
    items.push({
      date,
      column,
      label: COLUMN_LABELS[column],
      scheduleDesc: describeSchedule(config.columns[column]),
      status: entry?.status ?? "待选话题",
      overdue,
      topic: entry?.topic,
      thesis: entry?.thesis,
      filename: entry?.filename,
      cardFilename: entry?.cardFilename,
      lastPublishedDate: lastPublishedDate(state, column),
    });
  };

  // 逾期项（旧到新）：到期未标记已发布的一律保留
  const windowStart = addDays(dateStr, -lookback);
  const scanStart = windowStart > config.startDate ? windowStart : config.startDate;
  for (let d = scanStart; d < dateStr; d = addDays(d, 1)) {
    for (const col of dueColumnsOn(config, d)) {
      const entry = entryByKey.get(`${d}|${col}`);
      if (entry?.status === "已发布") continue;
      push(d, col, true);
    }
  }
  // 当日到期
  for (const col of dueColumnsOn(config, dateStr)) push(dateStr, col, false);

  return items;
}

export interface ScheduleDay {
  date: string;
  weekday: string;
  columns: Array<{ column: WorkflowColumn; label: string; status: QueueStatus | null }>;
}

/** 未来 N 天排期预览（含起始日） */
export function schedulePreview(
  config: WorkflowConfig,
  state: WorkflowState,
  fromDate: string,
  days = 7,
): ScheduleDay[] {
  const entryByKey = new Map(state.entries.map((e) => [`${e.date}|${e.column}`, e]));
  const out: ScheduleDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(fromDate, i);
    out.push({
      date,
      weekday: weekdayLabel(date),
      columns: dueColumnsOn(config, date).map((col) => ({
        column: col,
        label: COLUMN_LABELS[col],
        status: entryByKey.get(`${date}|${col}`)?.status ?? null,
      })),
    });
  }
  return out;
}

/** 最近完成记录（已发布，倒序） */
export function recentCompleted(state: WorkflowState, limit = 10): QueueEntry[] {
  return state.entries
    .filter((e) => e.status === "已发布")
    .sort((a, b) => (b.updatedAt ?? b.date).localeCompare(a.updatedAt ?? a.date))
    .slice(0, limit);
}

/* ---------------- 多渠道版本（小红书 / 头条号文案） ---------------- */

export interface ChannelVersions {
  title: string;
  /** 小红书文案：标题 + 全文纯文本 + 话题标签（不截断，2026-12-13 Yong 定） */
  xiaohongshu: string;
  /** 头条号版：标题 + 正文纯文本 + 数据来源行 */
  toutiao: string;
  /** 话题标签行（小红书富文本版文末用） */
  tags: string;
  /** 数据来源行（头条富文本版文末用，正文已含则为空） */
  sourceLine: string;
  /** 清洗后的正文 Markdown（渠道富文本版渲染用，含插入图片） */
  cleanedMarkdown: string;
}

function extractTitle(markdown: string, fallback: string): string {
  const line = String(markdown ?? "")
    .split(/\r?\n/)
    .find((l) => /^#\s+/.test(l.trim()) && !/最终推荐标题/.test(l));
  const title = line ? line.replace(/^#\s+/, "").replace(/\*\*/g, "").trim() : "";
  return title || fallback;
}

/** Markdown → 纯文本段落（去标记/图片/表格行，保留段落与小标题文字） */
export function markdownToPlainText(markdown: string): string {
  const body = extractBodyMarkdown(markdown);
  const rawLines = body.split(/\r?\n/);
  const lines: string[] = [];
  for (let idx = 0; idx < rawLines.length; idx++) {
    let line = rawLines[idx]!.trim();
    if (!line) {
      lines.push("");
      continue;
    }
    const imgLine = line.match(/^!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)$/);
    if (imgLine) {
      // 纯文本带不了图：在图片位置留图源标注行（下一行已有标注则不重复），前后空行
      lines.push("");
      const next = (rawLines[idx + 1] ?? "").trim().replace(/^\*|\*$/g, "");
      if (imgLine[1] && !/^图源：/.test(next)) lines.push(imgLine[1]);
      lines.push("");
      continue;
    }
    if (/^\|?[\s:|-]+\|?$/.test(line) && line.includes("-")) continue; // 表格分隔行
    if (line.startsWith("|")) {
      line = line.replace(/^\||\|$/g, "").split("|").map((c) => c.trim()).filter(Boolean).join("｜");
    }
    line = line
      .replace(/^#{1,6}\s+/, "")
      .replace(/^>\s?/, "")
      .replace(/^[-*]\s+/, "· ")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .trim();
    if (line) lines.push(line);
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * 由成稿 Markdown 生成小红书/头条号文案。
 * 输入先过读者面清洗，保证渠道版同样零 [E编号]、零内部术语。
 */
export function buildChannelVersions(opts: {
  markdown: string;
  topic?: string;
  columnLabel?: string;
  sourceNames?: string[];
  sourceMap?: Record<string, string>;
}): ChannelVersions {
  const cleaned = cleanReaderMarkdown(opts.markdown, {
    sourceMap: opts.sourceMap,
    sourceNames: opts.sourceNames,
    keepStructure: true,
  });
  const title = extractTitle(cleaned, opts.topic || "EVSir 汽车产业情报");
  const plain = markdownToPlainText(cleaned);

  const tags = [...new Set([opts.topic, "新能源汽车", "汽车产业", "EVSir"].filter(Boolean) as string[])]
    .map((t) => `#${t.replace(/\s+/g, "")}`)
    .join(" ");
  // 小红书版 = 全文（标题 + 全文纯文本 + 标签），不做摘要截断
  const xiaohongshu = [title, "", plain, "", tags].join("\n").trim() + "\n";

  const sourceLine = plain.includes("数据来源：EVSir")
    ? ""
    : `数据来源：EVSir（evsir.vip）${opts.sourceNames?.length ? `及所引信源：${opts.sourceNames.join("、")}` : ""}。`;
  const toutiao = `${title}\n\n${plain}${sourceLine ? `\n\n${sourceLine}` : ""}\n`;

  return { title, xiaohongshu, toutiao, tags, sourceLine, cleanedMarkdown: cleaned };
}
