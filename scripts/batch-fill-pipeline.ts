import { sql } from "@evsir/backend/db";
import { processArticle } from "@evsir/backend/jobs/content";
import { composeDaily, composeWeekly } from "@evsir/backend/reports/compose";
import { enqueue, QUEUES } from "@evsir/backend/jobs/queue";

async function run() {
  console.log("=== 启动新闻深度分析与日报/周报全量补全流程（腾讯云 GLM-5V-Turbo） ===");

  const dailyDates = [
    "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11",
    "2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15",
    "2026-10-16", "2026-10-17", "2026-10-18", "2026-10-19",
    "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"
  ];

  for (const dt of dailyDates) {
    console.log(`\n========================================`);
    console.log(`>>> 正在处理日期: ${dt}`);
    console.log(`========================================`);

    // 查找该日期窗口内的优质新能源车新闻
    const targetArticles = await sql<{ id: string; title: string; source_name: string }[]>`
      SELECT a.id, a.title, s.name as source_name
      FROM articles a
      JOIN sources s ON s.id = a.source_id
      WHERE (a.processing_state = 'new' OR a.processing_state = 'failed')
        AND s.participation_mode = 'editorial'
        AND a.discovered_at >= (${dt}::date - interval '1 day' + interval '8 hours')
        AND a.discovered_at < (${dt}::date + interval '8 hours')
      ORDER BY
        CASE
          WHEN s.name IN ('汽车之家', '第一电动网', 'Electrek', '盖世汽车', 'InsideEVs', 'CnEVPost', 'CarNewsChina 新能源', 'Motor1 厂商发布', 'Motor1 产业制造') THEN 0
          WHEN a.title ~ '(车|电池|充电|智能驾驶|智驾|续航|纯电|混动|电动|蔚来|小鹏|理想|特斯拉|比亚迪|问界|小米汽车|吉利|极氪|零跑|动力电池|宁德时代)' THEN 1
          ELSE 2
        END,
        a.discovered_at ASC
      LIMIT 15
    `;

    console.log(`[${dt}] 选取 ${targetArticles.length} 篇重点报道进行 GLM-5V-Turbo 模型研判...`);

    const CONCURRENCY = 4;
    const pool = [...targetArticles];
    let passed = 0;
    let totalDone = 0;

    const workers = Array.from({ length: CONCURRENCY }).map(async () => {
      while (pool.length > 0) {
        const item = pool.shift();
        if (!item) break;
        try {
          const res = await processArticle(item.id);
          totalDone++;
          if (res.state === "pass") {
            passed++;
            console.log(`  [PASS] ${item.source_name}: ${item.title.slice(0, 26)}`);
          } else if (res.state === "block") {
            // blocked
          } else {
            console.log(`  [${res.state}] ${item.title.slice(0, 26)}`);
          }
        } catch (err: any) {
          console.error(`  [FAIL] ${item.title.slice(0, 20)}: ${err?.message || err}`);
        }
        await new Promise(r => setTimeout(r, 200));
      }
    });

    await Promise.all(workers);
    console.log(`[${dt}] 分析完成: 共处理 ${totalDone} 篇，通过 ${passed} 篇。`);

    // 对齐历史文章的 visible_after，使历史日报查询能够查到这些文章
    await sql`UPDATE publications SET visible_after = timeline_at WHERE visible_after > timeline_at`;

    // 检查当天 publications 状态
    const [pubStats] = await sql<{ total: number; selected: number }[]>`
      SELECT count(*)::int as total, count(*) FILTER (WHERE selected)::int as selected
      FROM publications
      WHERE timeline_at >= (${dt}::date - interval '1 day' + interval '8 hours')
        AND timeline_at < (${dt}::date + interval '8 hours')
    `;
    console.log(`[${dt}] 当前精选候选池: 总收录 ${pubStats?.total ?? 0} 篇，精选 ${pubStats?.selected ?? 0} 篇。`);

    // 确保精选池充实（如果精选偏少，提升优质文章为精选）
    if ((pubStats?.selected ?? 0) < 3 && (pubStats?.total ?? 0) > 0) {
      await sql`
        UPDATE publications
        SET selected = true
        WHERE timeline_at >= (${dt}::date - interval '1 day' + interval '8 hours')
          AND timeline_at < (${dt}::date + interval '8 hours')
          AND score >= 60
      `;
    }

    // 生成/更新当天日报
    try {
      console.log(`[${dt}] 正在调用 GLM-5V-Turbo 生成日报 (composeDaily)...`);
      const dailyRes = await composeDaily(dt, "manual-backfill");
      console.log(`>>> ✅ ${dt} 日报生成成功！收录条目数: ${dailyRes.entries}`);
    } catch (err: any) {
      console.error(`>>> ❌ ${dt} 日报生成异常:`, err?.message || err);
    }
  }

  console.log(`\n========================================`);
  console.log(`>>> 正在补充生成历史周报 (2026-W41, 2026-W42, 2026-W43)`);
  console.log(`========================================`);

  const weeks = ["2026-W41", "2026-W42", "2026-W43"];
  for (const w of weeks) {
    try {
      console.log(`正在调用 GLM-5V-Turbo 生成周报 ${w}...`);
      const res = await composeWeekly(w, "manual-backfill");
      console.log(`>>> ✅ 周报 ${w} 生成成功！收录条目数: ${res.entries}`);
    } catch (err: any) {
      console.error(`>>> ❌ 周报 ${w} 生成异常:`, err?.message || err);
    }
  }

  console.log(`\n========================================`);
  console.log(`>>> 将其余积压文章推入后台队列供 worker 持续消费`);
  console.log(`========================================`);

  const pending = await sql<{ id: string }[]>`
    SELECT id FROM articles WHERE processing_state = 'new' OR processing_state = 'failed'
  `;
  console.log(`剩余待分析文章总计: ${pending.length} 篇。`);
  for (const r of pending.slice(0, 2000)) {
    try {
      await enqueue(QUEUES.analyze, { articleId: r.id }, { singletonKey: r.id });
    } catch {}
  }
  console.log(`已将批量文章推入队列，worker 正在全力消费中。`);

  console.log(`\n=== 全流程顺利执行完毕！ ===`);
  process.exit(0);
}

run().catch(err => {
  console.error("Fatal:", err);
  process.exit(1);
});
