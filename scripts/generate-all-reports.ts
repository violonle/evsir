import { sql } from "@evsir/backend/db";
import { composeDaily, composeWeekly } from "@evsir/backend/reports/compose";

async function run() {
  console.log("=== 1. 对齐 publications 时间戳，确保历史报表可见 ===");
  const updateRes = await sql`
    UPDATE publications SET visible_after = timeline_at WHERE visible_after > timeline_at RETURNING article_id
  `;
  console.log(`对齐了 ${updateRes.length} 篇补录文章的时间戳。`);

  // 优化 10月8日 至 10月23日 候选池：如果某天精选数偏少，放宽门槛确保日报丰富
  const dates = [
    "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11",
    "2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15",
    "2026-10-16", "2026-10-17", "2026-10-18", "2026-10-19",
    "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"
  ];

  for (const dt of dates) {
    await sql`
      UPDATE publications
      SET selected = true
      WHERE timeline_at >= (${dt}::date - interval '1 day' + interval '8 hours')
        AND timeline_at < (${dt}::date + interval '8 hours')
        AND score >= 55
    `;
  }
  console.log("已优化各日期的精选候选集。");

  console.log("\n=== 2. 全量补充生成日报（2026-10-08 至 2026-10-23） ===");
  for (const dt of dates) {
    try {
      console.log(`正在生成 ${dt} 日报...`);
      const res = await composeDaily(dt, "manual-backfill");
      console.log(`>>> ✅ 日报 ${dt} 生成成功！收录条目: ${res.entries}`);
    } catch (err: any) {
      console.error(`>>> ❌ 日报 ${dt} 生成失败:`, err?.message || err);
    }
  }

  console.log("\n=== 3. 全量补充生成周报（2026-W41, 2026-W42, 2026-W43） ===");
  const weeks = ["2026-W41", "2026-W42", "2026-W43"];
  for (const w of weeks) {
    try {
      console.log(`正在生成周报 ${w}...`);
      const res = await composeWeekly(w, "manual-backfill");
      console.log(`>>> ✅ 周报 ${w} 生成成功！收录条目: ${res.entries}`);
    } catch (err: any) {
      console.error(`>>> ❌ 周报 ${w} 生成失败:`, err?.message || err);
    }
  }

  console.log("\n=== 4. 汇总查看生成后的全部日报与周报 ===");
  const reports = await sql<{ kind: string; key: string; lead_title: string; events: number; generated_at: Date }[]>`
    SELECT kind, key, content->'lead'->>'title' as lead_title,
           coalesce((content->'metrics'->>'totalEvents')::int, (content->'metrics'->>'totalStories')::int, 0) as events,
           generated_at
    FROM reports
    WHERE key >= '2026-10-08' OR kind = 'weekly'
    ORDER BY kind, key DESC
  `;
  console.table(reports);

  console.log("\n=== 全部补充生成已完成！ ===");
  process.exit(0);
}

run().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
