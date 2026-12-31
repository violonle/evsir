#!/usr/bin/env node
// EVSir 公众号全链路内容生产 CLI
// 用法示例：
//   node wechat-pipeline/cli.ts radar
//   node wechat-pipeline/cli.ts pack --topic "换电"
//   node wechat-pipeline/cli.ts generate --column signal --topic "换电" --thesis "增程的未来是纯电，纯电的未来是换电"
//   node wechat-pipeline/cli.ts render --input wechat-pipeline/output/xxx.md

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { productionDaily, DAILY_ORIGIN, EvsirClient, formatPackMarkdown, formatRadarMarkdown } from "./src/evsir-client.ts";
import { buildCandidates, formatSelectMarkdown, scoreGraphEntities, scoreHotStories, scoreTrends } from "./src/select.ts";
import { buildBriefPrompt, buildDailyBrief, formatBriefMarkdown } from "./src/brief.ts";
import { buildEvidencePackV2, formatPackV2Markdown } from "./src/pack.ts";
import { formatVerifyMarkdown, mergeProofreadFindings, verifyDraft } from "./src/verify.ts";
import {
  buildProofreadPrompt,
  countArticleWords,
  evidenceSourceMap,
  evidenceSourceMapFromMarkdown,
  packSourceNames,
  parseProofreadResponse,
} from "./src/article.ts";
import type { EvidencePackV2 } from "./src/pack.ts";
import { buildBrandCard } from "./src/card.ts";
import { buildEditorialPrompt, type ColumnType } from "./src/prompts.ts";
import { callChatModel } from "./src/llm.ts";
import { buildWechatPreviewHtmlAsync, type BannerStyle } from "./src/wechat-html.ts";
import {
  isDateStr,
  queueForDate,
  readWorkflowConfig,
  readWorkflowState,
  recentCompleted,
  schedulePreview,
  shanghaiToday,
  weekdayLabel,
  COLUMN_LABELS as WORKFLOW_COLUMN_LABELS,
} from "./src/workflow.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = path.join(__dirname, "output");
const BANNER_DIR = path.resolve(__dirname, "..", "公众号通栏");

/** 轻量加载 wechat-pipeline/.env（不覆写外部已设置的环境变量） */
function loadLocalEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!existsSync(envPath)) return;
  const raw = readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) process.env[key] = val;
  }
}

function parseArgs(argv: string[]) {
  const command = argv[0] ?? "help";
  const flags: Record<string, string | boolean> = {};
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    }
  }
  return { command, flags };
}

function llmConfig() {
  return {
    baseUrl: process.env.LLM_API_BASE_URL || "https://api.deepseek.com/v1",
    apiKey: process.env.LLM_API_KEY || "",
    model: process.env.LLM_MODEL || "deepseek-chat",
    temperature: Number(process.env.LLM_TEMPERATURE ?? 0.7),
    enableThinking: process.env.LLM_ENABLE_THINKING === "false" ? false : undefined,
  };
}

/** 模型通读（有 key 时可选，失败不阻断） */
async function withLlmProofread(markdown: string, report: ReturnType<typeof verifyDraft>) {
  if (!process.env.LLM_API_KEY) return report;
  try {
    const prompt = buildProofreadPrompt(markdown);
    const res = await callChatModel(llmConfig(), [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ]);
    return mergeProofreadFindings(report, parseProofreadResponse(res.content));
  } catch {
    return report;
  }
}

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function slugify(input: string): string {
  return (
    input
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "topic"
  );
}

function ensureOutputDir() {
  mkdirSync(OUTPUT_DIR, { recursive: true });
}

function printHelp() {
  console.log(`
EVSir 公众号内容生产流 CLI（零改动主站，直连 evsir.vip 公开 API）

命令：
  queue     [--date YYYY-MM-DD]       今日待发队列：五栏目发布周期算出到期栏目（逾期保留）+ 未来7天排期
  select                              三指标交叉选品：趋势动量 × 多信源聚合 × 图谱新边，输出选题推荐单
  brief     [--date YYYY-MM-DD]       日报简报：全量日报解构分拣（必读/扫读/剔除），与日报并行的新栏目
            [--dry-run]               仅出简报骨架与 AI 解构 Prompt，不调用大模型
  radar                               拉取 evsir.vip 最新趋势雷达、热点事件与活跃实体，输出选题单
  pack      --topic <关键词>           证据包 v2：30天时间线 + 同事件合并 + 证据编号 + 数据/引语表 + 反差候选
            [--story <publicId>]      可选：指定某个热点事件的 public_id
            [--days <天数>]           时间线回溯天数（默认 30）
            [--legacy]                使用旧版证据包格式
  card      --topic <关键词>           生成品牌图卡 HTML（趋势动量 + 关键数字 + 图谱关系，黄黑品牌版式）
  verify    --input <草稿.md>          成稿核查：数字与断言逐项回查证据包（纯文本，无需大模型）
            --pack <证据包.md>
  generate  --column <栏目>            全链路：拉取证据包 → 调大模型成稿 → 渲染公众号排版 HTML
            [--topic <关键词>]         栏目可选：signal（信号拐点）| graph（图谱拆局）| digest（周期信号榜）| cards（小绿书卡片）
            [--story <publicId>]
            [--thesis "<核心主张>"]     注入你的个人立场与核心观点
            [--from-pack <文件路径>]    直接复用已有证据包 Markdown，跳过联网拉取
            [--dry-run]               仅导出证据包与组装好的 Prompt，不调用大模型
  render    --input <Markdown路径>     将人工润色后的 Markdown 重新渲染为带通栏的公众号 HTML
            [--banner <样式>]          compact | full | horizontal | yellow

示例：
  node wechat-pipeline/cli.ts radar
  node wechat-pipeline/cli.ts generate --column signal --topic "换电" --thesis "增程的未来是纯电，纯电的未来是换电"
  node wechat-pipeline/cli.ts generate --column digest
  node wechat-pipeline/cli.ts render --input wechat-pipeline/output/2026-12-12-换电-signal.md
`);
}

async function main() {
  loadLocalEnv();
  const { command, flags } = parseArgs(process.argv.slice(2));

  const baseUrl = String(flags["base-url"] || process.env.EVSIR_BASE_URL || "https://evsir.vip");
  const cookie = process.env.EVSIR_COOKIE || "";
  const bannerStyle = (String(flags.banner || process.env.WECHAT_BANNER_STYLE || "compact")) as BannerStyle;

  if (command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return;
  }

  ensureOutputDir();

  if (command === "queue") {
    const date = isDateStr(flags.date) ? flags.date : shanghaiToday();
    const config = readWorkflowConfig(OUTPUT_DIR);
    const state = readWorkflowState(OUTPUT_DIR);
    const items = queueForDate(config, state, date);
    console.log(`\n📋 ${date}（${weekdayLabel(date)}）待发队列（配置：output/workflow-config.json，状态：output/workflow-state.json）\n`);
    if (!items.length) console.log("  今天没有到期栏目。");
    for (const item of items) {
      console.log(
        `  ${item.overdue ? "⚠️ 逾期" : "📌 到期"} ${item.date} ${item.label}（${item.scheduleDesc}）｜状态：${item.status}` +
          `${item.topic ? `｜话题：${item.topic}` : ""}${item.filename ? `｜稿件：${item.filename}` : ""}` +
          `｜上次已发布：${item.lastPublishedDate ?? "无"}`,
      );
    }
    console.log(`\n🗓️ 未来 7 天排期（自 ${date} 起）\n`);
    for (const day of schedulePreview(config, state, date, 7)) {
      const cols = day.columns
        .map((c) => `${c.label}${c.status ? `（${c.status}）` : ""}`)
        .join("、");
      console.log(`  ${day.date} ${day.weekday}：${cols || "无到期栏目"}`);
    }
    const recent = recentCompleted(state, 5);
    if (recent.length) {
      console.log(`\n✅ 最近完成（已发布）\n`);
      for (const e of recent) {
        console.log(`  ${e.date} ${WORKFLOW_COLUMN_LABELS[e.column]}${e.topic ? `｜${e.topic}` : ""}${e.filename ? `｜${e.filename}` : ""}`);
      }
    }
    console.log(`\n提示：工作台「今日工作流」里点选话题一键生成；公众号只到复制就绪 + 标记已发布，不自动发表。`);
    return;
  }

  const client = new EvsirClient({ baseUrl, cookie });

  if (command === "select") {
    console.log(`正在从 ${baseUrl} 拉取三指标并交叉判定选题...`);
    const inputs = await client.fetchSelectInputs();
    const trends = scoreTrends(inputs.trends);
    const hot = scoreHotStories(inputs.hotEntries);
    const graph = scoreGraphEntities(inputs.entities, inputs.relations);
    const candidates = buildCandidates({ trends, hot, graph, hotTopics: inputs.hotTopics });
    const md = formatSelectMarkdown({ fetchedAt: inputs.fetchedAt, baseUrl, trends, hot, graph, candidates });
    const outPath = path.join(OUTPUT_DIR, `${dateStamp()}-select.md`);
    writeFileSync(outPath, md, "utf8");
    console.log(`\n✅ 选题推荐单已生成：${outPath}\n`);
    console.log(md);
    return;
  }

  if (command === "brief") {
    const date = typeof flags.date === "string" ? flags.date : shanghaiToday();
    const dryRun = Boolean(flags["dry-run"]);
    console.log(`正在从 ${DAILY_ORIGIN} 拉取${date ? ` ${date} ` : "最新一期"}日报并解构分拣...`);
    const [report, inputs] = await Promise.all([productionDaily(date), client.fetchSelectInputs()]);
    if (!report) {
      console.error(`未取到日报${date ? `（${date}）` : ""}，请确认日期或稍后重试`);
      process.exit(1);
    }
    const brief = buildDailyBrief({
      report,
      baseUrl: DAILY_ORIGIN,
      hotStoryIds: new Set(inputs.hotEntries.map((e: any) => String(e.story?.publicId ?? "")).filter(Boolean)),
      trendNames: scoreTrends(inputs.trends).map((t) => t.name),
      hotTopicNames: inputs.hotTopics.map((t: any) => String(t.name)),
    });
    const prompt = buildBriefPrompt(brief);
    const prefix = `${brief.date || dateStamp()}-brief`;
    const promptPath = path.join(OUTPUT_DIR, `${prefix}-prompt.txt`);
    writeFileSync(promptPath, `[SYSTEM]\n${prompt.system}\n\n[USER]\n${prompt.user}`, "utf8");

    let aiBody: string | undefined;
    if (!dryRun && process.env.LLM_API_KEY) {
      console.log(`正在调用大模型解构必读 ${brief.must.length} 条...`);
      const llmRes = await callChatModel(
        {
          baseUrl: process.env.LLM_API_BASE_URL || "https://api.deepseek.com/v1",
          apiKey: process.env.LLM_API_KEY,
          model: process.env.LLM_MODEL || "deepseek-chat",
          temperature: Number(process.env.LLM_TEMPERATURE ?? 0.7),
          enableThinking: process.env.LLM_ENABLE_THINKING === "false" ? false : undefined,
        },
        [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user },
        ],
      );
      aiBody = llmRes.content;
    }

    const md = formatBriefMarkdown(brief, aiBody);
    const mdPath = path.join(OUTPUT_DIR, `${prefix}.md`);
    writeFileSync(mdPath, md, "utf8");
    if (aiBody) {
      // AI 解构正文回查日报原文（必读条目摘要），核查报告与简报同目录
      const evidenceText = brief.must.map((i) => `${i.title}\n${i.summary}`).join("\n\n");
      const report = await withLlmProofread(aiBody, verifyDraft(aiBody, evidenceText));
      const verifyPath = path.join(OUTPUT_DIR, `${prefix}-verify.md`);
      writeFileSync(verifyPath, formatVerifyMarkdown(report, `${prefix}.md`), "utf8");
      console.log(
        `🔍 核查报告：${verifyPath}（有据 ${report.summary.supported} / 对不上 ${report.summary.mismatch} / 无据 ${report.summary.unsupported} / 通读校对 ${report.summary.proofread}）`,
      );
    }
    console.log(
      `\n✅ 日报简报已生成：${mdPath}（全量 ${brief.totalItems} → 必读 ${brief.must.length} / 扫读 ${brief.scan.length} / 剔除 ${brief.dropped.length}${aiBody ? "，含 AI 解构" : "，骨架版，AI 解构 Prompt 已导出"}）\n`,
    );
    console.log(md);
    return;
  }

  if (command === "radar") {
    console.log(`正在从 ${baseUrl} 拉取选题雷达...`);
    const radar = await client.fetchRadar();
    const md = formatRadarMarkdown(radar);
    const outPath = path.join(OUTPUT_DIR, `${dateStamp()}-radar.md`);
    writeFileSync(outPath, md, "utf8");
    console.log(`\n✅ 选题雷达单已生成：${outPath}\n`);
    console.log(md);
    return;
  }

  if (command === "pack") {
    const topic = typeof flags.topic === "string" ? flags.topic : "";
    const storyId = typeof flags.story === "string" ? flags.story : undefined;
    if (!topic && !storyId) {
      console.error("请至少提供 --topic <关键词> 或 --story <publicId>");
      process.exit(1);
    }
    const baseName = `${dateStamp()}-${slugify(topic || storyId || "pack")}-pack`;
    const mdPath = path.join(OUTPUT_DIR, `${baseName}.md`);
    const jsonPath = path.join(OUTPUT_DIR, `${baseName}.json`);
    if (flags.legacy) {
      console.log(`正在从 ${baseUrl} 打包「${topic || storyId}」的旧版结构化证据...`);
      const pack = await client.fetchTopicPack({ topic, storyId });
      writeFileSync(mdPath, formatPackMarkdown(pack), "utf8");
      writeFileSync(jsonPath, JSON.stringify(pack, null, 2), "utf8");
    } else {
      const days = typeof flags.days === "string" ? Number(flags.days) || 30 : 30;
      console.log(`正在从 ${baseUrl} 打包「${topic || storyId}」证据包 v2（近 ${days} 天时间线 + 同事件合并）...`);
      const pack = await buildEvidencePackV2(client, { topic, storyId, days, baseUrl });
      writeFileSync(mdPath, formatPackV2Markdown(pack), "utf8");
      writeFileSync(jsonPath, JSON.stringify(pack, null, 2), "utf8");
      console.log(
        `   原始 ${pack.stats.rawItems} 条 → 合并 ${pack.stats.mergedEvents} 个事件，证据 ${pack.evidence.length} 条，时间线 ${pack.timeline.length} 节点，反差候选 ${pack.contrasts.length} 组，信源配图 ${pack.images.length} 张`,
      );
    }
    console.log(`✅ 证据包已保存：\n  - Markdown: ${mdPath}\n  - JSON:     ${jsonPath}`);
    return;
  }

  if (command === "card") {
    const topic = typeof flags.topic === "string" ? flags.topic : "";
    if (!topic) {
      console.error("请提供 --topic <关键词>");
      process.exit(1);
    }
    console.log(`正在为「${topic}」生成品牌图卡...`);
    const card = await buildBrandCard(client, { topic, baseUrl });
    const outPath = path.join(OUTPUT_DIR, `${dateStamp()}-${slugify(topic)}-card.html`);
    writeFileSync(outPath, card.html, "utf8");
    console.log(`✅ 品牌图卡已生成：${outPath}`);
    console.log(
      `   趋势：${card.trendName ?? "无匹配趋势（已省略柱图）"}｜关键数字：${card.numbersUsed.join("、") || "无"}｜图谱关系：${card.relationsUsed.join("；") || "无"}`,
    );
    console.log(`   PNG：在 Mac 浏览器打开该 HTML 截图即可（VM 无浏览器，未引入重型渲染依赖）。`);
    return;
  }

  if (command === "verify") {
    const input = typeof flags.input === "string" ? flags.input : "";
    const packPath = typeof flags.pack === "string" ? flags.pack : "";
    if (!input || !existsSync(input) || !packPath || !existsSync(packPath)) {
      console.error("请提供存在的 --input <草稿.md> 与 --pack <证据包.md>");
      process.exit(1);
    }
    const report = verifyDraft(readFileSync(input, "utf8"), readFileSync(packPath, "utf8"));
    const outPath = input.replace(/\.md$/i, "") + "-verify.md";
    writeFileSync(outPath, formatVerifyMarkdown(report, path.basename(input)), "utf8");
    console.log(
      `✅ 核查完成：${outPath}（有据 ${report.summary.supported} / 对不上 ${report.summary.mismatch} / 无据 ${report.summary.unsupported}，共 ${report.summary.total} 项）`,
    );
    return;
  }

  if (command === "generate") {
    const column = (typeof flags.column === "string" ? flags.column : "signal") as ColumnType;
    if (!["signal", "graph", "digest", "cards"].includes(column)) {
      console.error("无效的 --column，可选值：signal | graph | digest | cards");
      process.exit(1);
    }
    const topic = typeof flags.topic === "string" ? flags.topic : column === "digest" ? "本周新能源汽车核心信号" : "";
    const storyId = typeof flags.story === "string" ? flags.story : undefined;
    const thesis = typeof flags.thesis === "string" ? flags.thesis : undefined;
    const fromPack = typeof flags["from-pack"] === "string" ? flags["from-pack"] : undefined;
    const dryRun = Boolean(flags["dry-run"]);

    let evidenceMarkdown = "";
    let packObj: EvidencePackV2 | null = null;
    const slug = slugify(topic || storyId || column);
    const prefix = `${dateStamp()}-${slug}-${column}`;

    if (fromPack) {
      if (!existsSync(fromPack)) {
        console.error(`找不到指定的证据包文件：${fromPack}`);
        process.exit(1);
      }
      evidenceMarkdown = readFileSync(fromPack, "utf8");
      console.log(`已加载本地证据包：${fromPack}`);
    } else {
      console.log(`1/3 正在从 ${baseUrl} 拉取「${topic || storyId || "本周信号"}」证据包 v2...`);
      const pack = await buildEvidencePackV2(client, { topic, storyId, baseUrl });
      packObj = pack;
      evidenceMarkdown = formatPackV2Markdown(pack, { forPrompt: true });
      const packPath = path.join(OUTPUT_DIR, `${prefix}-pack.md`);
      writeFileSync(packPath, evidenceMarkdown, "utf8");
      writeFileSync(path.join(OUTPUT_DIR, `${prefix}-pack.json`), JSON.stringify(pack, null, 2), "utf8");
      console.log(`    证据包已保存：${packPath}（证据 ${pack.evidence.length} 条，时间线 ${pack.timeline.length} 节点，信源配图 ${pack.images.length} 张）`);
    }

    const prompt = buildEditorialPrompt({
      column,
      topic: topic || storyId || "本周行业信号",
      thesis,
      evidenceMarkdown,
    });

    const promptPath = path.join(OUTPUT_DIR, `${prefix}-prompt.txt`);
    writeFileSync(promptPath, `[SYSTEM]\n${prompt.system}\n\n[USER]\n${prompt.user}`, "utf8");

    if (dryRun) {
      console.log(`\n✅ Dry-run 完成（未调用模型）。已导出完整 Prompt：${promptPath}`);
      return;
    }

    console.log(`2/3 正在调用大模型生成「${prompt.columnLabel}」初稿...`);
    const llmRes = await callChatModel(llmConfig(), [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ]);

    const articleContent = llmRes.content;

    const mdPath = path.join(OUTPUT_DIR, `${prefix}.md`);
    writeFileSync(mdPath, articleContent, "utf8");

    // 成稿核查：数字与断言逐项回查证据包 + 通读校对，报告与草稿同目录
    const verifyReport = await withLlmProofread(articleContent, verifyDraft(articleContent, evidenceMarkdown));
    const verifyPath = path.join(OUTPUT_DIR, `${prefix}-verify.md`);
    writeFileSync(verifyPath, formatVerifyMarkdown(verifyReport, `${prefix}.md`), "utf8");
    console.log(
      `    核查报告：${verifyPath}（有据 ${verifyReport.summary.supported} / 对不上 ${verifyReport.summary.mismatch} / 无据 ${verifyReport.summary.unsupported} / 通读校对 ${verifyReport.summary.proofread}）`,
    );

    console.log(`3/3 正在渲染微信公众号排版 HTML（固定模板 top.png + bottom.png）...`);
    const html = await buildWechatPreviewHtmlAsync({
      title: "",
      markdown: articleContent,
      columnLabel: prompt.columnLabel,
      bannerStyle,
      bannerDir: BANNER_DIR,
      sourceUrl: baseUrl,
      sourceMap: packObj ? evidenceSourceMap(packObj) : evidenceSourceMapFromMarkdown(evidenceMarkdown),
      sourceNames: packSourceNames(packObj),
    });
    const htmlPath = path.join(OUTPUT_DIR, `${prefix}-wechat.html`);
    writeFileSync(htmlPath, html, "utf8");

    console.log(`\n✅ 全链路生成完成！`);
    console.log(`  - 模型：${llmRes.model}${llmRes.usage?.total_tokens ? `（Token: ${llmRes.usage.total_tokens}）` : ""}`);
    console.log(`  - Markdown 初稿：${mdPath}`);
    console.log(`  - 公众号排版预览：${htmlPath}`);
    console.log(`\n提示：用浏览器打开 HTML 预览，点击右上角「一键复制到公众号后台」即可直接粘贴发布；如需修改文字，编辑 Markdown 后执行 render 命令重新生成 HTML。`);
    return;
  }

  if (command === "render") {
    const input = typeof flags.input === "string" ? flags.input : "";
    if (!input || !existsSync(input)) {
      console.error("请通过 --input 指定存在的 Markdown 文件路径");
      process.exit(1);
    }
    const markdown = readFileSync(input, "utf8");
    const packMdPath = input.replace(/\.md$/i, "") + "-pack.md";
    const packJsonPath = input.replace(/\.md$/i, "") + "-pack.json";
    let packObj: EvidencePackV2 | null = null;
    if (existsSync(packJsonPath)) {
      try { packObj = JSON.parse(readFileSync(packJsonPath, "utf8")) as EvidencePackV2; } catch { packObj = null; }
    }
    const html = await buildWechatPreviewHtmlAsync({
      title: "",
      markdown,
      bannerStyle,
      bannerDir: BANNER_DIR,
      sourceUrl: baseUrl,
      sourceMap: packObj
        ? evidenceSourceMap(packObj)
        : existsSync(packMdPath)
          ? evidenceSourceMapFromMarkdown(readFileSync(packMdPath, "utf8"))
          : undefined,
      sourceNames: packSourceNames(packObj),
    });
    console.log(`   正文字数约 ${countArticleWords(markdown)} 字（读者面已清洗证据编号/内部术语）`);
    const outPath = input.replace(/\.md$/i, "") + "-wechat.html";
    writeFileSync(outPath, html, "utf8");
    console.log(`✅ 公众号排版 HTML 已重新生成：${outPath}`);
    return;
  }

  console.error(`未知命令：${command}`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  console.error(`\n❌ 执行失败：${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
