import { sql } from "@evsir/backend/db";
import { processArticle } from "@evsir/backend/jobs/content";
import { composeDaily, composeWeekly } from "@evsir/backend/reports/compose";

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  console.log("=== 1. 重置所有失败文章为 new 状态 ===");
  await sql`
    UPDATE articles
    SET processing_state = 'new', processing_attempts = 0, processing_error = NULL, processing_retry_at = NULL
    WHERE processing_state = 'failed'
  `;

  const allDates = [
    "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11",
    "2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15",
    "2026-10-16", "2026-10-17", "2026-10-18", "2026-10-19",
    "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"
  ];

  console.log("\n=== 2. 平滑研判各日期的重点行业报道 (避开TPM限制) ===");
  for (const dt of allDates) {
    // 检查当天已有多少篇入选
    const [stat] = await sql<{ cnt: string }[]>`
      SELECT count(*) as cnt FROM publications
      WHERE timeline_at >= (${dt}::date - interval '1 day' + interval '8 hours')
        AND timeline_at < (${dt}::date + interval '8 hours')
        AND selected = true
    `;
    const curSel = parseInt(stat?.cnt || "0", 10);
    console.log(`\n[${dt}] 当前已入选条目数: ${curSel}`);

    // 如果当天已入选条目少于 10 篇，选取最有价值的候选文章进行分析
    if (curSel < 10) {
      const needed = 12 - curSel;
      const candidates = await sql<{ id: string; title: string; source_name: string }[]>`
        SELECT a.id, a.title, s.name as source_name
        FROM articles a
        JOIN sources s ON s.id = a.source_id
        WHERE a.processing_state = 'new'
          AND a.discovered_at >= (${dt}::date - interval '1 day' + interval '8 hours')
          AND a.discovered_at < (${dt}::date + interval '8 hours')
        ORDER BY
          CASE
            WHEN s.name IN ('汽车之家', '第一电动网', 'Electrek', '盖世汽车', 'InsideEVs', 'CnEVPost', 'CarNewsChina 新新能源') THEN 0
            WHEN a.title ~ '(车|电池|充电|智能驾驶|智驾|续航|纯电|混动|电动|蔚来|小鹏|理想|特斯拉|比亚迪|问界|小米汽车|吉利|极氪|零跑)' THEN 1
            ELSE 2
          END,
          a.discovered_at ASC
        LIMIT ${needed * 2}
      `;

      console.log(`[${dt}] 准备对 ${candidates.length} 篇核心候选报道进行研判...`);
      for (const item of candidates) {
        try {
          const res = await processArticle(item.id);
          console.log(`  [${res.state}] ${item.source_name}: ${item.title.slice(0, 26)}`);
        } catch (err: any) {
          console.warn(`  [ERR] ${item.title.slice(0, 20)}: ${err?.message || err}`);
          if (err?.message?.includes("429")) {
            console.log("  >>> 检测到 TPM 限制，等待 5 秒缓冲...");
            await sleep(5000);
          }
        }
        // 平缓休眠 1.5 秒，保证 TPM 远离上限
        await sleep(1500);
      }
    }

    // 确保时间戳对齐且高质量报道被 selected
    await sql`UPDATE publications SET visible_after = timeline_at WHERE visible_after > timeline_at`;
    await sql`
      UPDATE publications
      SET selected = true
      WHERE timeline_at >= (${dt}::date - interval '1 day' + interval '8 hours')
        AND timeline_at < (${dt}::date + interval '8 hours')
        AND score >= 50
    `;

    // 重新合成日报
    try {
      const res = await composeDaily(dt, "manual-backfill");
      console.log(`>>> ✅ [${dt}] 日报合成成功！收录条目: ${res.entries}`);
    } catch (err: any) {
      console.error(`>>> ❌ [${dt}] 日报生成跳过:`, err?.message || err);
    }
  }

  console.log("\n=== 3. 重新计算生成 W41, W42, W43 周报 ===");
  for (const w of ["2026-W41", "2026-W42", "2026-W43"]) {
    try {
      const res = await composeWeekly(w, "manual-backfill");
      console.log(`>>> ✅ 周报 ${w} 生成成功！收录条目: ${res.entries}`);
    } catch (err: any) {
      console.error(`>>> ❌ 周报 ${w} 失败:`, err?.message || err);
    }
  }

  console.log("\n=== 全部平稳回填与报表生成任务完成！ ===");
  process.exit(0);
}

run().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
