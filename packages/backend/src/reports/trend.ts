// Trend reports are generated only when an administrator requests them; public reads never call a model.
import { z } from "zod";
import { topicMatchTags, loadTopic } from "../publication/topics.ts";
import { selectedCondition } from "../publication/items.ts";
import { modelFor } from "../editorial/models.ts";
import { promptText, promptVersion } from "../editorial/prompts.ts";
import { sql } from "../db.ts";
import { chatJson } from "../providers/llm.ts";
import { completeReceipt } from "../providers/receipts.ts";

export const TREND_REPORT_PERIODS = ["seven_days", "thirty_days", "ninety_days", "one_eighty_days"] as const;
export type TrendReportPeriod = typeof TREND_REPORT_PERIODS[number];
const DAYS: Record<TrendReportPeriod, number> = { seven_days: 7, thirty_days: 30, ninety_days: 90, one_eighty_days: 180 };
const TREND_REPORT_VERSION = promptVersion("trend-report");

const TrendReportSchema = z.object({
  summary: z.string().trim().min(1).max(1000),
  keyEventRefs: z.array(z.number().int().positive()).max(6).catch([]),
  keyCompanies: z.array(z.string().trim().min(1).max(100)).max(8).catch([]),
  trendScore: z.coerce.number().min(0).max(100),
  futureOutlook: z.string().trim().max(600).catch(""),
});

export interface TrendReportContent {
  summary: string;
  keyEvents: Array<{ itemId: string; title: string; sourceName: string; timelineAt: string }>;
  keyCompanies: string[];
  trendScore: number;
  futureOutlook: string;
}

export async function generateTrendReport(reportId: number, topicSlug: string, period: TrendReportPeriod) {
  const topic = await loadTopic(topicSlug);
  const [entity] = topic ? [] : await sql<Array<{ id: string; name: string }>>`
    SELECT id, name FROM entities WHERE id = ${topicSlug} AND active AND entity_type IN ('company', 'product', 'technology', 'event')`;
  if (!topic && !entity) throw new Error("趋势主题不存在。");
  const topicName = topic?.name ?? entity!.name;
  const now = new Date();
  const since = new Date(now.getTime() - DAYS[period] * 86_400_000);
  const tags = topic ? topicMatchTags(topic) : [`entity:${topicSlug}`];
  const rows = await sql<Array<{ id: string; title: string; summary: string | null; source_name: string; timeline_at: Date; score: number | null }>>`
    SELECT p.article_id AS id, p.title, p.summary, s.name AS source_name, p.timeline_at, p.score
    FROM publications p JOIN sources s ON s.id = p.source_id
    WHERE ${selectedCondition(now)} AND p.eligible AND p.timeline_at >= ${since} AND p.tags && ${tags}::text[]
    ORDER BY p.score DESC NULLS LAST, p.timeline_at DESC, p.article_id DESC
    LIMIT 60`;
  if (rows.length === 0) throw new Error("该时间范围内没有已发布的精选信号，无法生成报告。");

  const material = rows.map((row, index) => `${index + 1}. ${row.title}｜${row.summary ?? ""}｜来源：${row.source_name}｜时间：${row.timeline_at.toISOString()}｜精选分：${row.score ?? "无"}`).join("\n");
  const model = await modelFor("report");
  const result = await chatJson({
    model,
    purpose: "report_trend",
    subject: `trend-report:${topicSlug}:${period}`,
    promptVersion: TREND_REPORT_VERSION,
    system: promptText("trend-report"),
    user: `主题：${topicName}\n统计窗口：最近 ${DAYS[period]} 天，截止 ${now.toISOString()}\n\n精选材料（编号供 keyEventRefs 引用）：\n${material}`,
    schema: TrendReportSchema,
    temperature: 0.25,
    maxTokens: 1800,
  });

  const content: TrendReportContent = {
    summary: result.data.summary,
    keyEvents: result.data.keyEventRefs.flatMap((reference) => {
      const row = rows[reference - 1];
      return row ? [{ itemId: row.id, title: row.title, sourceName: row.source_name, timelineAt: row.timeline_at.toISOString() }] : [];
    }),
    keyCompanies: [...new Set(result.data.keyCompanies)].slice(0, 8),
    trendScore: Math.round(result.data.trendScore),
    futureOutlook: result.data.futureOutlook,
  };
  await sql.begin(async (tx) => {
    const [before] = await tx<Array<{ content: Record<string, unknown>; revision: number; generated_at: Date }>>`
      SELECT content, revision, generated_at FROM trend_reports WHERE id = ${reportId} FOR UPDATE`;
    if (!before) throw new Error("趋势报告任务已取消。");
    const revision = before.revision + (Object.keys(before.content ?? {}).length ? 1 : 0);
    if (revision > before.revision) {
      await tx`INSERT INTO trend_report_revisions (report_id, revision, content, generated_at, reason, actor)
        VALUES (${reportId}, ${before.revision}, ${tx.json(before.content as never)}, ${before.generated_at}, '模型重新生成', 'worker')`;
    }
    await tx`UPDATE trend_reports SET status = 'ready', content = ${tx.json(content as never)}, generated_at = now(),
      model = ${result.model}, prompt_version = ${TREND_REPORT_VERSION}, revision = ${revision}, origin = 'model', last_error = NULL, updated_at = now()
      WHERE id = ${reportId}`;
    await completeReceipt(tx, result.receiptId);
  });
  return { reportId, topicSlug, period, items: rows.length };
}
