import { sql } from "@evsir/backend/db";
import { processArticle } from "@evsir/backend/jobs/content";
import { composeDaily, composeWeekly } from "@evsir/backend/reports/compose";

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  console.log("=== 1. 重置所有未处理/失败新闻为 new 状态 ===");
  await sql`
    UPDATE articles
    SET processing_state = 'new', processing_attempts = 0, processing_error = NULL, processing_retry_at = NULL
    WHERE processing_state = 'failed'
  `;

  const articles = await sql<{ id: string; title: string; source_name: string; discovered_at: Date }[]>`
    SELECT a.id, a.title, s.name as source_name, a.discovered_at
    FROM articles a
    JOIN sources s ON s.id = a.source_id
    WHERE a.processing_state = 'new'
    ORDER BY a.discovered_at ASC
  `;

  console.log(`当前待处理新闻总计: ${articles.length} 篇。`);
  console.log(`模型: XingChenAGI/Xing4.0-29B (硅基流动)`);

  let count = 0;
  let passCount = 0;
  let blockCount = 0;

  console.log("\n=== 2. 开始逐篇研判新闻 ===");
  for (const item of articles) {
    count++;
    try {
      const res = await processArticle(item.id);
      if (res.state === "pass") {
        passCount++;
        console.log(`[${count}/${articles.length}] [PASS] ${item.source_name}: ${item.title.slice(0, 26)}`);
      } else if (res.state === "block") {
        blockCount++;
        console.log(`[${count}/${articles.length}] [BLOCK] ${item.title.slice(0, 24)}`);
      } else {
        console.log(`[${count}/${articles.length}] [${res.state}] ${item.title.slice(0, 24)}`);
      }
    } catch (err: any) {
      console.warn(`[${count}/${articles.length}] [ERR] ${item.title.slice(0, 20)}: ${err?.message || err}`);
      if (err?.message?.includes("429")) {
        console.log("  >>> 检测到 TPM 限频，暂停 15 秒等待 Token 窗口刷新...");
        await sleep(15000);
      }
    }

    // 每次处理休眠 4 秒，确保每分钟累计请求 Token 远离上限
    await sleep(4000);

    // 阶段性对齐时间戳
    if (count % 25 === 0 || count === articles.length) {
      console.log(`\n>>> 阶段汇总 (${count}/${articles.length}) | 入选: ${passCount} | 拦截: ${blockCount} <<<`);
      await sql`UPDATE publications SET visible_after = timeline_at WHERE visible_after > timeline_at`;
      await sql`UPDATE publications SET selected = true WHERE score >= 50`;
    }
  }

  console.log("\n=== 3. 正在逐日生成与刷新历史各期日报 (2026-10-08 至 2026-10-23) ===");
  await sql`UPDATE publications SET visible_after = timeline_at WHERE visible_after > timeline_at`;
  await sql`UPDATE publications SET selected = true WHERE score >= 50`;

  const allDates = [
    "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11",
    "2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15",
    "2026-10-16", "2026-10-17", "2026-10-18", "2026-10-19",
    "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"
  ];

  for (const dt of allDates) {
    try {
      const res = await composeDaily(dt, "xing4.0-backfill");
      console.log(`>>> ✅ [${dt}] 日报合成成功！收录条目: ${res.entries}`);
    } catch (err: any) {
      console.warn(`>>> ⚠️ [${dt}] 日报跳过: ${err?.message || err}`);
    }
    await sleep(500);
  }

  console.log("\n=== 4. 正在刷新生成 W41, W42, W43 周报 ===");
  for (const w of ["2026-W41", "2026-W42", "2026-W43"]) {
    try {
      const res = await composeWeekly(w, "xing4.0-backfill");
      console.log(`>>> ✅ 周报 [${w}] 生成成功！收录条目: ${res.entries}`);
    } catch (err: any) {
      console.warn(`>>> ⚠️ 周报 [${w}] 失败: ${err?.message || err}`);
    }
    await sleep(500);
  }

  console.log("\n=== 全量回填与报表生成圆满完成！ ===");
  process.exit(0);
}

run().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
