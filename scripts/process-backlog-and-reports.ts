import { sql } from "@evsir/backend/db";
import { processArticle, requeueFailed } from "@evsir/backend/jobs/content";
import { composeDaily, composeWeekly } from "@evsir/backend/reports/compose";

async function run() {
  console.log("=== 1. 重置所有失败文章为 new 状态 ===");
  const requeueRes = await requeueFailed(null);
  console.log(`已将 ${requeueRes.requeued} 篇失败文章重置为 new 状态。`);

  const dailyDates = [
    "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11",
    "2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15",
    "2026-10-16", "2026-10-17", "2026-10-18", "2026-10-19",
    "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"
  ];

  console.log("=== 2. 按天优先处理新能源汽车核心信源报道，并逐步补齐日报 ===");

  for (const dt of dailyDates) {
    console.log(`\n--- 开始处理 ${dt} 的核心文章 ---`);
    // 找出该日期窗口的核心文章（前一天 08:00 到 当天 08:00）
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
          WHEN s.name IN ('汽车之家', '第一电动网', 'Electrek', '盖世汽车', 'InsideEVs', 'CnEVPost', 'CarNewsChina 新能源') THEN 0
          WHEN a.title ~ '(车|电池|充电|智能驾驶|智驾|续航|纯电|混动|电动|蔚来|小鹏|理想|特斯拉|比亚迪|问界|小米汽车|吉利|极氪|零跑)' THEN 1
          ELSE 2
        END,
        a.discovered_at ASC
      LIMIT 25
    `;

    console.log(`${dt} 找到 ${articles.length} 篇核心文章，开始分析...`);

    // 并发 5 处理
    const CONCURRENCY = 5;
    const queue = [...articles];
    let ok = 0;
    const workers = Array.from({ length: CONCURRENCY }).map(async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        if (!item) break;
        try {
          const res = await processArticle(item.id);
          if (res.state === "pass") {
            ok++;
            console.log(`  [PASS] ${item.source_name}: ${item.title.slice(0, 25)}`);
          } else if (res.state === "block") {
            // block
          } else {
            console.log(`  [${res.state}] ${item.title.slice(0, 25)}`);
          }
        } catch (err: any) {
          console.error(`  [ERR] ${item.title.slice(0, 25)}:`, err?.message || err);
        }
        await new Promise(r => setTimeout(r, 100));
      }
    });

    await Promise.all(workers);

    // 立即为该日期生成/更新日报
    try {
      console.log(`正在生成 ${dt} 日报...`);
      const dailyRes = await composeDaily(dt, "manual-backfill");
      console.log(`>>> ${dt} 日报生成完毕，包含条目: ${dailyRes.entries}`);
    } catch (err: any) {
      console.error(`>>> ${dt} 日报生成失败:`, err?.message || err);
    }
  }

  console.log("\n=== 3. 补充生成过去未生成的周报 ===");
  const weeklyLabels = ["2026-W41", "2026-W42", "2026-W43"];
  for (const w of weeklyLabels) {
    try {
      console.log(`正在生成周报: ${w}...`);
      const res = await composeWeekly(w, "manual-backfill");
      console.log(`>>> 周报 ${w} 生成完毕，包含条目: ${res.entries}`);
    } catch (err: any) {
      console.error(`>>> 周报 ${w} 生成失败:`, err?.message || err);
    }
  }

  console.log("\n=== 4. 将剩余所有 new 状态文章全量放入队列，供 worker 持续处理 ===");
  const remaining = await sql<{ id: string }[]>`
    SELECT id FROM articles WHERE processing_state = 'new'
  `;
  console.log(`当前剩余待处理文章总数: ${remaining.length}，将分批推进处理...`);

  // 取前 1000 篇入队分析
  const { enqueue, QUEUES } = await import("@evsir/backend/jobs/queue");
  for (const r of remaining.slice(0, 1000)) {
    await enqueue(QUEUES.analyze, { articleId: r.id }, { singletonKey: r.id });
  }
  console.log(`已将 1000 篇推入后台队列，worker 正在全力消费中。`);

  console.log("\n=== 核心回填完成，汇报状态 ===");
  process.exit(0);
}

run().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
