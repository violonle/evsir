import type { PgBoss } from "pg-boss";
import { sql } from "../db.ts";
import { TREND_REPORT_PERIODS, generateTrendReport, type TrendReportPeriod } from "../reports/trend.ts";
import { ensureQueue, QUEUES } from "./queue.ts";

interface TrendReportJob {
  reportId: number;
  topicSlug: string;
  period: TrendReportPeriod;
}

export async function registerTrendReportJobs(boss: PgBoss) {
  await ensureQueue(QUEUES.trendReport);
  await boss.work<TrendReportJob>(QUEUES.trendReport, { localConcurrency: 1, pollingIntervalSeconds: 2 }, async ([job]) => {
    if (!job) return;
    const { reportId, topicSlug, period } = job.data;
    if (!Number.isSafeInteger(reportId) || !topicSlug || !TREND_REPORT_PERIODS.includes(period)) throw new Error("Invalid trend report job.");
    await sql`UPDATE trend_reports SET status = 'running', last_error = NULL, updated_at = now() WHERE id = ${reportId}`;
    try {
      return await generateTrendReport(reportId, topicSlug, period);
    } catch (error) {
      const message = error instanceof Error && error.message.includes("没有已发布的精选信号")
        ? error.message
        : "生成失败；请查看模型回执与 worker 日志。";
      await sql`UPDATE trend_reports SET status = 'failed', last_error = ${message}, updated_at = now() WHERE id = ${reportId}`;
      throw error;
    }
  });
}
