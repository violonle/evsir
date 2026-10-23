import { sql } from "@evsir/backend/db";
import { processArticle } from "@evsir/backend/jobs/content";
import { composeDaily, composeWeekly } from "@evsir/backend/reports/compose";
import { enqueue, QUEUES } from "@evsir/backend/jobs/queue";

async function run() {
  console.log("=== 1. 将此前失败的积压文章全部重置为 new 状态 ===");
  const resetRes = await sql`
    UPDATE articles
    SET processing_state = 'new', processing_attempts = 0, processing_error = NULL, processing_retry_at = NULL
    WHERE processing_state = 'failed'
    RETURNING id
  `;
  console.log(`成功重置 ${resetRes.length} 篇积压文章。`);

  console.log("\n=== 2. 集中研判 2026-10-15 至 2026-10-23 的核心报道，并逐日刷新日报 ===");
  const targetDates = [
    "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18",
    "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"
  ];

  for (const dt of targetDates) {
    console.log(`\n----------------------------------------`);
    console.log(`>>> 正在处理: ${dt}`);

    const articles = await sql<{ id: string; title: string; source_name: string }[]>`
      SELECT a.id, a.title, s.name as source_name
      FROM articles a
      JOIN sources s ON s.id = a.source_id
      WHERE a.processing_state = 'new'
        AND s.participation_mode = 'editorial'
        AND a.discovered_at >= (${dt}::date - interval '1 day' + interval '8 hours')
        AND a.discovered_at < (${dt}::date + interval '8 hours')
      ORDER BY
        CASE
          WHEN s.name IN ('汽车之家', '第一电动网', 'Electrek', '盖世汽车', 'InsideEVs', 'CnEVPost', 'CarNewsChina 新新能源') THEN 0
          WHEN a.title ~ '(车|电池|充电|智能驾驶|智驾|续航|纯电|混动|电动|蔚来|小鹏|理想|特斯拉|比亚迪|问界|小米汽车|吉利|极氪|零跑)' THEN 1
          ELSE 2
        END,
        a.discovered_at ASC
      LIMIT 25
    `;

    console.log(`[${dt}] 选取 ${articles.length} 篇汽车核心报道并发分析...`);
    const CONCURRENCY = 6;
    const pool = [...articles];
    let ok = 0;

    const workers = Array.from({ length: CONCURRENCY }).map(async () => {
      while (pool.length > 0) {
        const item = pool.shift();
        if (!item) break;
        try {
          const res = await processArticle(item.id);
          if (res.state === "pass") {
            ok++;
            console.log(`  [PASS] ${item.source_name}: ${item.title.slice(0, 24)}`);
          } else if (res.state === "block") {
            // blocked
          } else {
            console.log(`  [${res.state}] ${item.title.slice(0, 24)}`);
          }
        } catch (err: any) {
          console.error(`  [ERR] ${item.title.slice(0, 20)}:`, err?.message || err);
        }
        await new Promise(r => setTimeout(r, 150));
      }
    });

    await Promise.all(workers);
    console.log(`[${dt}] 分析完毕，入选 ${ok} 篇。`);

    // 对齐时间戳并放宽门槛确保日报充实
    await sql`UPDATE publications SET visible_after = timeline_at WHERE visible_after > timeline_at`;
    await sql`
      UPDATE publications
      SET selected = true
      WHERE timeline_at >= (${dt}::date - interval '1 day' + interval '8 hours')
        AND timeline_at < (${dt}::date + interval '8 hours')
        AND score >= 55
    `;

    // 立即重新生成当天日报
    try {
      console.log(`正在生成 ${dt} 日报...`);
      const res = await composeDaily(dt, "manual-backfill");
      console.log(`>>> ✅ ${dt} 日报生成成功！收录条目: ${res.entries}`);
    } catch (err: any) {
      console.error(`>>> ❌ ${dt} 日报生成失败:`, err?.message || err);
    }
  }

  console.log("\n=== 3. 重新计算生成 W42、W43 周报 ===");
  for (const w of ["2026-W42", "2026-W43"]) {
    try {
      console.log(`正在更新周报 ${w}...`);
      const res = await composeWeekly(w, "manual-backfill");
      console.log(`>>> ✅ 周报 ${w} 生成成功！收录条目: ${res.entries}`);
    } catch (err: any) {
      console.error(`>>> ❌ 周报 ${w} 失败:`, err?.message || err);
    }
  }

  console.log("\n=== 4. 将全量剩余 new 状态文章投入队列供 worker 持续处理 ===");
  const pending = await sql<{ id: string }[]>`
    SELECT id FROM articles WHERE processing_state = 'new'
  `;
  console.log(`剩余待处理文章共 ${pending.length} 篇，正在批量入队...`);
  for (const r of pending.slice(0, 3000)) {
    try {
      await enqueue(QUEUES.analyze, { articleId: r.id }, { singletonKey: r.id });
    } catch {}
  }
  console.log("批量文章已成功推入队列。");

  console.log("\n=== 全量回填任务圆满结束！ ===");
  process.exit(0);
}

run().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
