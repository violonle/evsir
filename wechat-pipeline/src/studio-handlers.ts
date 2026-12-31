import { productionGraph, graphSlice, graphFocus, relatedReadings, entitySources, graphTypes, categories } from "./production-graph.ts";
import { buildSeries, seriesCharts, graphSlide, graphSeries } from "./series.ts";
import { createHash } from "node:crypto";
// EVSir 公众号可视化工作台业务处理器
// F UI 升级：推荐单（select）/ 日报简报（brief）/ 证据包审阅（pack v2 勾选）/
// 核查报告（verify）/ 主理人三改位 / 品牌图卡（card）/ 稿件状态流（drafts-meta.json）
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { productionDaily, DAILY_ORIGIN, EvsirClient, formatRadarMarkdown } from "./evsir-client.ts";
import { buildCandidates, scoreGraphEntities, scoreHotStories, scoreTrends } from "./select.ts";
import { buildBriefPrompt, buildDailyBrief, formatBriefMarkdown, normalizeBriefTitle, briefImagesFromReport } from "./brief.ts";
import { buildEvidencePackV2, formatPackV2Markdown, type EvidencePackV2 } from "./pack.ts";
import { formatVerifyMarkdown, mergeProofreadFindings, verifyDraft } from "./verify.ts";
import {
  buildProofreadPrompt,
  cleanReaderMarkdown,
  countArticleWords,
  evidenceSourceMap,
  evidenceSourceMapFromMarkdown,
  packSourceNames,
  parseProofreadResponse,
} from "./article.ts";
import { buildBrandCard } from "./card.ts";
import { buildEditorialPrompt, type ColumnType } from "./prompts.ts";
import { callChatModel } from "./llm.ts";
import { graphAnalysisPrompt, parseGraphAnalysis } from "./graph-analysis.ts";
import {
  buildWechatArticleFragment,
  fetchImagesAsDataUris,
  buildWechatArticleFragmentAsync,
  buildWechatPreviewHtmlAsync,
  extractArticleBody,
  extractMarkdownImageUrls,
  markdownToChannelHtml,
  type BannerStyle,
} from "./wechat-html.ts";
import { readPipelineConfig, savePipelineConfig, type AppConfig } from "./config.ts";
import {
  COLUMN_LABELS as WORKFLOW_COLUMN_LABELS,
  WORKFLOW_COLUMNS,
  buildChannelVersions,
  isDateStr,
  queueForDate,
  readWorkflowConfig,
  readWorkflowState,
  recentCompleted,
  saveWorkflowConfig,
  schedulePreview,
  shanghaiToday,
  upsertQueueEntry,
  weekdayLabel,
  type QueueStatus,
  type WorkflowColumn,
  type WorkflowConfig,
} from "./workflow.ts";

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

// 稿件状态流：只做标记，绝不自动发布；状态与三改位存 output/drafts-meta.json
export type DraftStatus = "草稿" | "待主理人改" | "可发布" | "已发布";
const DRAFT_STATUSES: DraftStatus[] = ["草稿", "待主理人改", "可发布", "已发布"];

interface DraftMeta {
  status: DraftStatus;
  thesis?: string;
  title?: string;
  lead?: string;
  /** 工作流挂载信息：栏目 / 周期日期 / 话题 */
  column?: string;
  queueDate?: string;
  topic?: string;
  updatedAt?: string;
}

export function createStudioHandlers(rootDir: string) {
  const outputDir = path.join(rootDir, "output");
  const bannerDir = path.resolve(rootDir, "..", "公众号通栏");
  const metaPath = path.join(outputDir, "drafts-meta.json");
  mkdirSync(outputDir, { recursive: true });

  // 平台图片签名会过期。按完整 URL 缓存成功嵌入的图片，原稿继续保留信源链接。
  const imageDir = path.join(outputDir, ".images");
  const imagePath = (url: string) => path.join(imageDir, createHash("sha256").update(url).digest("hex"));
  async function draftImages(markdown: string, previewOnly = false) {
    const images: Record<string, string | null> = {};
    const missing: string[] = [];
    for (const url of extractMarkdownImageUrls(markdown)) {
      if (existsSync(imagePath(url))) images[url] = readFileSync(imagePath(url), "utf8");
      else if (url.startsWith("asset:")) images[url] = null;
      else missing.push(url);
    }
    if (previewOnly || !missing.length) return images;
    const fetched = await fetchImagesAsDataUris(missing);
    for (const [url, value] of Object.entries(fetched)) {
      if (!value) continue;
      mkdirSync(imageDir, { recursive: true });
      writeFileSync(imagePath(url), value);
    }
    return { ...images, ...fetched };
  }

  function safeDraftPath(name: string): string | null {
    const base = path.basename(name);
    if (!base.endsWith(".md") || base.includes("..")) return null;
    return path.join(outputDir, base);
  }

  function readMeta(): Record<string, DraftMeta> {
    try {
      return existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, "utf8")) : {};
    } catch {
      return {};
    }
  }

  function writeMeta(meta: Record<string, DraftMeta>) {
    writeFileSync(metaPath, JSON.stringify(meta, null, 2), "utf8");
  }

  function patchMeta(name: string, patch: Partial<DraftMeta>) {
    const meta = readMeta();
    const base = path.basename(name);
    meta[base] = { ...(meta[base] ?? {status: "草稿"}), ...patch, updatedAt: new Date().toISOString() };
    writeMeta(meta);
    return meta[base];
  }

  function graphArgs(body: Record<string,unknown>) {
    return {entityId:String(body.entityId || ""),category:String(body.category || ""),entityType:String(body.entityType || "")};
  }

  async function refreshGraph(pack:EvidencePackV2 | null) {
    if (!pack || (!pack.graph.edges.length && !pack.graph.nodes.length)) return pack;
    const old=pack.graph.focus;
    const query=old ? new URL(old.api).searchParams : null;
    const net=await productionGraph(query?.get("category") || "",query?.get("type") || "").catch(()=>null);
    if(net) pack.graph=graphSlice(net,pack.topic,old?.root.id);
    else if(!old) pack.graph={nodes:[],edges:[]};
    return pack;
  }

  function makeClient() {
    const cfg = readPipelineConfig(rootDir);
    return { cfg, client: new EvsirClient({ baseUrl: cfg.EVSIR_BASE_URL, cookie: cfg.EVSIR_COOKIE }) };
  }

  /** 按勾选过滤证据包后重新格式化：取消勾选的证据（及其数据/引语/时间线节点）不进 Prompt */
  function selectEvidence(pack: EvidencePackV2, ids?: string[]): EvidencePackV2 {
    if (!pack.evidence.length) throw new Error("没有找到相关报道，请换一个关键词。");
    if (!ids) return pack;
    const keep = new Set(ids);
    const evidence = pack.evidence.filter(e => keep.has(e.id));
    if (!evidence.length) throw new Error("请至少选择一条报道。");
    if (evidence.length === pack.evidence.length) return pack;
    return {
      ...pack, evidence, trends: [], graph: { nodes: [], edges: [] },
      timeline: pack.timeline.filter(t => t.evidenceId && keep.has(t.evidenceId)),
      keyNumbers: pack.keyNumbers.filter(n => keep.has(n.evidenceId)),
      keyQuotes: pack.keyQuotes.filter(q => keep.has(q.evidenceId)),
      contrasts: pack.contrasts.filter(c => keep.has(c.evidenceId)),
      images: (pack.images ?? []).filter(img => keep.has(img.evidenceId)),
    };
  }

  function llmCall(cfg: AppConfig) {
    return async (messages: Array<{ role: "system" | "user"; content: string }>) => {
      const res = await callChatModel(
        {
          baseUrl: cfg.LLM_API_BASE_URL,
          apiKey: cfg.LLM_API_KEY,
          model: cfg.LLM_MODEL,
          temperature: Number(cfg.LLM_TEMPERATURE || 0.7),
          enableThinking: cfg.LLM_ENABLE_THINKING === "false" ? false : undefined,
        },
        messages,
      );
      return res.content;
    };
  }

  /** 模型通读（可选，失败不阻断）：结果合并进核查报告 */
  async function withLlmProofread(cfg: AppConfig, markdown: string, report: ReturnType<typeof verifyDraft>) {
    if (!cfg.LLM_API_KEY) return report;
    try {
      const prompt = buildProofreadPrompt(markdown);
      const text = await llmCall(cfg)([
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ]);
      return mergeProofreadFindings(report, parseProofreadResponse(text));
    } catch {
      return report;
    }
  }

  interface SelectedImage {
    url: string;
    sourceName?: string;
    sourceUrl?: string;
    evidenceId?: string;
    position?: string | number; // head | middle | tail | 段落序号（插在该段之后，0 起）
  }

  /** 把勾选的信源配图插入正文 Markdown（已插入的同 URL 跳过，未勾选不进稿） */
  function insertSelectedImages(markdown: string, selected: SelectedImage[]): string {
    let md = markdown;
    for (const img of selected) {
      if (!img?.url || md.includes(img.url)) continue;
      const caption = `图源：${img.sourceName || "EVSir 信源"}${img.sourceUrl ? ` · [原文](${img.sourceUrl})` : ""}`;
      const block = `![图源：${img.sourceName || "EVSir 信源"}](${img.url})
*${caption}*`;
      const pos = img.position ?? "middle";
      if (pos === "head") {
        const titleMatch = md.match(/^#\s+.+$/m);
        md = titleMatch?.index !== undefined
          ? `${md.slice(0, titleMatch.index + titleMatch[0].length)}\n\n${block}\n${md.slice(titleMatch.index + titleMatch[0].length)}`
          : `${block}\n\n${md}`;
      } else if (pos === "tail") {
        md = `${md.trim()}\n\n${block}\n`;
      } else {
        const blocks = md.split(/\n{2,}/);
        const paraIdx = blocks.map((b, i) => (/^#{1,3}\s/.test(b.trim()) || !b.trim() ? -1 : i)).filter((i) => i >= 0);
        const target =
          typeof pos === "number"
            ? paraIdx[Math.min(Math.max(pos, 0), paraIdx.length - 1)]
            : paraIdx[Math.floor(paraIdx.length / 2)];
        if (target === undefined) md = `${md.trim()}\n\n${block}\n`;
        else {
          blocks.splice(target + 1, 0, block);
          md = blocks.join("\n\n");
        }
      }
    }
    return md;
  }

  /** 读草稿配套证据包 JSON（配图清单/信源映射），无则 null */
  function readPackJsonForDraft(draftPath: string): EvidencePackV2 | null {
    const packJsonPath = draftPath.replace(/\.md$/, "-pack.json");
    try {
      return existsSync(packJsonPath) ? (JSON.parse(readFileSync(packJsonPath, "utf8")) as EvidencePackV2) : null;
    } catch {
      return null;
    }
  }

  /**
   * 多渠道版本自动保存：公众号通栏 HTML 已由生成/渲染路径落盘（<prefix>-wechat.html），
   * 这里补小红书文案 / 头条号版纯文本与 channels.json 元数据，稿件旁文件存放。
   */
  function saveChannels(
    filename: string,
    markdown: string,
    opts: {
      topic?: string;
      columnLabel?: string;
      sourceNames?: string[];
      sourceMap?: Record<string, string>;
      cardFilename?: string;
    } = {},
  ) {
    const base = path.basename(filename).replace(/\.md$/, "");
    const versions = buildChannelVersions({ markdown, ...opts });
    const xiaohongshuFile = `${base}-xiaohongshu.txt`;
    const toutiaoFile = `${base}-toutiao.txt`;
    writeFileSync(path.join(outputDir, xiaohongshuFile), versions.xiaohongshu, "utf8");
    writeFileSync(path.join(outputDir, toutiaoFile), versions.toutiao, "utf8");
    const prev = readChannelsFile(base);
    const meta = {
      title: versions.title,
      topic: opts.topic ?? prev?.topic ?? "",
      columnLabel: opts.columnLabel ?? prev?.columnLabel ?? "",
      wechatHtmlFile: existsSync(path.join(outputDir, `${base}-wechat.html`)) ? `${base}-wechat.html` : prev?.wechatHtmlFile ?? "",
      xiaohongshuFile,
      toutiaoFile,
      cardHtmlFile: opts.cardFilename ?? prev?.cardHtmlFile ?? "",
      updatedAt: new Date().toISOString(),
    };
    writeFileSync(path.join(outputDir, `${base}-channels.json`), JSON.stringify(meta, null, 2), "utf8");
    return { ...versions, files: meta };
  }

  function readChannelsFile(base: string): Record<string, string> | null {
    try {
      const p = path.join(outputDir, `${base}-channels.json`);
      return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
    } catch {
      return null;
    }
  }

  /**
   * 读稿件渠道版本：每次按当前稿件正文重新生成（存量稿重复制也生效，
   * 不读旧的短版 txt），并渲染小红书/头条富文本版：段间真实空段落
   * （不用 CSS margin，两家编辑器剥样式）、图片用原始 https URL
   * （base64 会被小红书剥离），供 ClipboardItem text/html 复制。
   */
  async function loadChannels(filename: string) {
    const draftPath = safeDraftPath(filename);
    if (!draftPath || !existsSync(draftPath)) throw new Error("找不到该草稿文件");
    const pack = readPackJsonForDraft(draftPath);
    const draftMeta = readMeta()[path.basename(filename)];
    const sourceMap = pack ? evidenceSourceMap(pack) : undefined;
    const saved = saveChannels(filename, readFileSync(draftPath, "utf8"), {
      topic: draftMeta?.topic,
      sourceNames: packSourceNames(pack),
      sourceMap,
    });

    const imageUrls = extractMarkdownImageUrls(saved.cleanedMarkdown);
    const { bodyMarkdown } = extractArticleBody(saved.cleanedMarkdown);
    const bodyHtml = markdownToChannelHtml(cleanReaderMarkdown(bodyMarkdown, { sourceMap }))
      .replace(/src="(asset:[a-f0-9]{64})"/g, (_, url) => existsSync(imagePath(url)) ? 'src="' + readFileSync(imagePath(url), "utf8") + '"' : "");
    const esc = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const BLANK = "\n<p><br></p>\n";
    const wrap = (tail: string) =>
      `<p><strong>${esc(saved.title)}</strong></p>${BLANK}${bodyHtml}` +
      (tail ? `${BLANK}<p>${esc(tail)}</p>` : "");
    const xiaohongshuHtml = wrap(saved.tags);
    const toutiaoHtml = wrap(saved.sourceLine);
    const { cleanedMarkdown: _drop, ...rest } = saved;
    return {
      filename: path.basename(filename),
      ...rest,
      xiaohongshuHtml,
      toutiaoHtml,
      imageCount: imageUrls.length,
      // 图片以原始 https URL 随文（非 base64），计数=随文图片数
      imagesEmbedded: imageUrls.length,
    };
  }

  /** 标题清洗：wechat-html 偶尔把「最终推荐标题」当标题、候选带 ** 残留，这里兜底 */
  function cleanTitles(markdown: string, rendered: { title?: string; candidateTitles?: string[] }) {
    let title = (rendered.title ?? "").replace(/\*\*/g, "").trim();
    if (!title || title === "最终推荐标题") {
      const line = markdown.split(/\r?\n/).find((l) => /^#\s+/.test(l.trim()) && !/最终推荐标题/.test(l));
      title = line ? line.replace(/^#\s+/, "").replace(/\*\*/g, "").trim() : "";
    }
    const candidateTitles = (rendered.candidateTitles ?? []).map((t) => t.replace(/\*\*/g, "").trim()).filter(Boolean);
    return { title, candidateTitles };
  }

  /** 主理人三改位合并：标题替换正文首个一级标题，前 150 字开头插入标题之后（已存在则不重复） */
  function applyThreeEdits(markdown: string, edits: { title?: string; lead?: string }): string {
    let md = markdown;
    const title = edits.title?.trim().replace(/\*\*/g, "");
    if (title) {
      if (/^#\s+(?!最终推荐标题).+$/m.test(md)) md = md.replace(/^#\s+(?!最终推荐标题).+$/m, `# ${title}`);
      else md = `# ${title}\n\n${md}`;
    }
    const lead = edits.lead?.trim();
    if (lead && !md.includes(lead.slice(0, 30))) {
      const titleMatch = md.match(/^#\s+.+$/m);
      if (titleMatch?.index !== undefined) {
        const insertAt = titleMatch.index + titleMatch[0].length;
        md = `${md.slice(0, insertAt)}\n\n${lead}\n${md.slice(insertAt)}`;
      } else {
        md = `${lead}\n\n${md}`;
      }
    }
    return md;
  }

  return {
    importImage(body: Record<string, unknown>) {
      const value = String(body.data ?? "");
      const match = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
      if (!match) throw Error("请选择 PNG、JPEG、WebP 或 GIF 图片");
      const bytes = Buffer.from(match[2], "base64");
      if (bytes.length > 4 * 1024 * 1024) throw Error("请选择 4 MB 以内的图片");
      const url = "asset:" + createHash("sha256").update(bytes).digest("hex");
      mkdirSync(imageDir, {recursive:true});
      writeFileSync(imagePath(url), value);
      return { url };
    },

    getConfig() {
      const cfg = readPipelineConfig(rootDir);
      return {
        EVSIR_BASE_URL: cfg.EVSIR_BASE_URL,
        EVSIR_COOKIE: "",
        LLM_API_BASE_URL: cfg.LLM_API_BASE_URL,
        LLM_MODEL: cfg.LLM_MODEL,
        LLM_TEMPERATURE: cfg.LLM_TEMPERATURE,
        LLM_ENABLE_THINKING: cfg.LLM_ENABLE_THINKING,
        WECHAT_BANNER_STYLE: cfg.WECHAT_BANNER_STYLE,
        hasApiKey: Boolean(cfg.LLM_API_KEY),
        maskedApiKey: cfg.LLM_API_KEY ? "已安全保存在本地" : "",
      };
    },

    updateConfig(body: Record<string, unknown>) {
      const patch: Partial<AppConfig> = {};
      if (typeof body.EVSIR_BASE_URL === "string") patch.EVSIR_BASE_URL = body.EVSIR_BASE_URL.trim();
      if (typeof body.EVSIR_COOKIE === "string" && body.EVSIR_COOKIE.trim()) patch.EVSIR_COOKIE = body.EVSIR_COOKIE.trim();
      if (typeof body.LLM_API_BASE_URL === "string") patch.LLM_API_BASE_URL = body.LLM_API_BASE_URL.trim();
      if (typeof body.LLM_API_KEY === "string" && body.LLM_API_KEY.trim()) patch.LLM_API_KEY = body.LLM_API_KEY.trim();
      if (typeof body.LLM_MODEL === "string") patch.LLM_MODEL = body.LLM_MODEL.trim();
      if (typeof body.LLM_TEMPERATURE === "string") patch.LLM_TEMPERATURE = body.LLM_TEMPERATURE.trim();
      if (typeof body.LLM_ENABLE_THINKING === "string") patch.LLM_ENABLE_THINKING = body.LLM_ENABLE_THINKING.trim();
      if (typeof body.WECHAT_BANNER_STYLE === "string") patch.WECHAT_BANNER_STYLE = body.WECHAT_BANNER_STYLE.trim() as BannerStyle;
      savePipelineConfig(rootDir, patch);
      return { ok: true };
    },

    async fetchRadar() {
      const { cfg, client } = makeClient();
      const radar = await client.fetchRadar();
      writeFileSync(path.join(outputDir, `${dateStamp()}-radar.md`), formatRadarMarkdown(radar), "utf8");
      return {
        fetchedAt: radar.fetchedAt,
        baseUrl: radar.baseUrl,
        premiumUnlocked: radar.premiumUnlocked,
        trends: radar.homeInsights?.trends ?? [],
        hotTopics: radar.homeInsights?.hotTopics ?? radar.homeInsights?.topics ?? [],
        trendingSignals: (radar.trendingSignals ?? []).slice(0, 10).map((s: any) => ({
          title: s.item?.title ?? s.title ?? "信号",
          source: s.item?.sourceName ?? s.item?.source?.name ?? "",
          score: s.momentumScore ?? s.score ?? "-",
        })),
        hotStories: (radar.hotStories ?? []).slice(0, 10).map((s: any) => ({
          publicId: s.story?.publicId ?? s.publicId ?? "",
          title: s.story?.title ?? s.title ?? "热点事件",
          reportCount: s.reportCount ?? 0,
          heat: s.heat ?? "-",
          sourceNames: s.sourceNames ?? [],
        })),
      };
    },

    /** 选题推荐单：三指标交叉判定 + 雷达明细（折叠区用） */
    async fetchSelect() {
      const { cfg, client } = makeClient();
      const inputs = await client.fetchSelectInputs();
      const trends = scoreTrends(inputs.trends);
      const hot = scoreHotStories(inputs.hotEntries);
      const graph = scoreGraphEntities(inputs.entities, inputs.relations);
      const candidates = buildCandidates({ trends, hot, graph, hotTopics: inputs.hotTopics });
      return {
        fetchedAt: inputs.fetchedAt,
        baseUrl: cfg.EVSIR_BASE_URL,
        candidates,
        detail: {
          trends: trends.slice(0, 8),
          hot: hot.slice(0, 8),
          graph: graph.slice(0, 8),
          hotTopics: inputs.hotTopics,
        },
      };
    },

    /** 日报简报分拣（不调用模型）：必读/扫读/剔除三级，带分数与剔除理由 */
    async fetchBrief(body: Record<string, unknown>) {
      const { cfg, client } = makeClient();
      const date = typeof body.date === "string" && body.date.trim() ? body.date.trim() : shanghaiToday();
      const [report, inputs] = await Promise.all([productionDaily(date), client.fetchSelectInputs()]);
      if (!report) throw new Error(`未取到日报${date ? `（${date}）` : ""}，请确认日期或稍后重试`);
      const brief = buildDailyBrief({
        report,
        baseUrl: DAILY_ORIGIN,
        hotStoryIds: new Set(inputs.hotEntries.map((e: any) => String(e.story?.publicId ?? "")).filter(Boolean)),
        trendNames: scoreTrends(inputs.trends).map((t) => t.name),
        hotTopicNames: inputs.hotTopics.map((t: any) => String(t.name)),
      });
      return { brief, hasApiKey: Boolean(cfg.LLM_API_KEY) };
    },

    /** 生成简报：有 key 走 AI 解构并核查，无 key 出骨架 + Prompt；落盘并渲染公众号预览 */
    async generateBrief(body: Record<string, unknown>) {
      const { cfg } = makeClient();
      const { brief } = await this.fetchBrief(body);
      const prompt = buildBriefPrompt(brief);
      const baseName = (brief.date || dateStamp()) + "-brief";
      let prefix = baseName;
      for (let n = 2; existsSync(path.join(outputDir, prefix + ".md")); n++) prefix = baseName + "-v" + n;
      writeFileSync(
        path.join(outputDir, `${prefix}-prompt.txt`),
        `[SYSTEM]\n${prompt.system}\n\n[USER]\n${prompt.user}`,
        "utf8",
      );

      let aiBody: string | undefined;
      let verify: ReturnType<typeof verifyDraft> | undefined;
      if (cfg.LLM_API_KEY) {
        const llmRes = await callChatModel(
          {
            baseUrl: cfg.LLM_API_BASE_URL,
            apiKey: cfg.LLM_API_KEY,
            model: cfg.LLM_MODEL,
            temperature: Number(cfg.LLM_TEMPERATURE || 0.7),
            enableThinking: cfg.LLM_ENABLE_THINKING === "false" ? false : undefined,
          },
          [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user },
          ],
        );
        aiBody = llmRes.content;
        const evidenceText = brief.must.map((i) => `${i.title}\n${i.summary}`).join("\n\n");
        verify = await withLlmProofread(cfg, aiBody, verifyDraft(aiBody, evidenceText));
        writeFileSync(
          path.join(outputDir, `${prefix}-verify.md`),
          formatVerifyMarkdown(verify, `${prefix}.md`),
          "utf8",
        );
      }

      const markdown = formatBriefMarkdown(brief, aiBody);
      const filename = `${prefix}.md`;
      writeFileSync(path.join(outputDir, filename), markdown, "utf8");
      writeFileSync(path.join(outputDir, `${prefix}-items.json`), JSON.stringify([...brief.must,...brief.scan].map(i=>({id:i.itemId,url:i.imageUrl,sourceName:i.sourceName,sourceUrl:i.siteUrl,title:i.title}))), "utf8");
      patchMeta(filename, { status: "待主理人改" });

      const briefSourceNames = [...new Set([...brief.must, ...brief.scan].map((i) => i.sourceName).filter(Boolean))];
      const rendered = await buildWechatArticleFragmentAsync({
        title: `EVSir 日报 | ${brief.date}`,
        markdown,
        bannerStyle: cfg.WECHAT_BANNER_STYLE,
        bannerDir,
        sourceUrl: cfg.EVSIR_BASE_URL,
        sourceNames: briefSourceNames,
      });
      // 多渠道版本自动保存（公众号通栏 HTML + 小红书文案 + 头条号版）
      writeFileSync(
        path.join(outputDir, `${prefix}-wechat.html`),
        await buildWechatPreviewHtmlAsync({
          title: `EVSir 日报 | ${brief.date}`,
          markdown,
          bannerStyle: cfg.WECHAT_BANNER_STYLE,
          bannerDir,
          sourceUrl: cfg.EVSIR_BASE_URL,
          sourceNames: briefSourceNames,
        }),
        "utf8",
      );
      const channels = saveChannels(filename, markdown, {
        topic: "日报简报",
        columnLabel: WORKFLOW_COLUMN_LABELS.brief,
        sourceNames: briefSourceNames,
      });
      return {
        filename,
        channels,
        brief,
        markdown,
        aiGenerated: Boolean(aiBody),
        prompt: aiBody ? undefined : `[SYSTEM]\n${prompt.system}\n\n[USER]\n${prompt.user}`,
        verify: verify ? { summary: verify.summary, findings: verify.findings } : undefined,
        fragmentHtml: rendered.fragmentHtml,
      };
    },

    /** 证据包审阅：拉 v2 证据包落盘，返回可勾选的证据清单 + 时间线 + 关键数据表 */
    async fetchPack(body: Record<string, unknown>) {
      const { cfg, client } = makeClient();
      const topic = String(body.topic ?? "").trim();
      const storyId = typeof body.storyId === "string" && body.storyId.trim() ? body.storyId.trim() : undefined;
      if (!topic && !storyId) throw new Error("请先填写主题关键词，或点选推荐选题。");
      const pack = await buildEvidencePackV2(client, { topic, storyId, baseUrl: cfg.EVSIR_BASE_URL, ...graphArgs(body) });
      const baseName = `${dateStamp()}-${slugify(topic || storyId || "pack")}-pack`;
      writeFileSync(path.join(outputDir, `${baseName}.md`), formatPackV2Markdown(pack), "utf8");
      writeFileSync(path.join(outputDir, `${baseName}.json`), JSON.stringify(pack, null, 2), "utf8");
      return {
        packFilename: `${baseName}.json`,
        topic: pack.topic,
        stats: pack.stats,
        evidence: pack.evidence.map((e) => ({
          id: e.id,
          title: e.title,
          summary: e.summary,
          date: e.date,
          score: e.score,
          sources: e.sources.map((s) => s.name),
          url: e.sources.find((s) => s.url)?.url ?? "",
        })),
        timeline: pack.timeline,
        keyNumbers: pack.keyNumbers,
        contrasts: pack.contrasts,
        images: pack.images ?? [],
      };
    },

    todayTasks() {
      const date = shanghaiToday();
      const items = queueForDate(readWorkflowConfig(outputDir), readWorkflowState(outputDir), date);
      const saved = readdirSync(outputDir).filter(f => f.endsWith("-pack.json")).sort().reverse().slice(0,20).flatMap(packFilename => {
        try {
          const pack = JSON.parse(readFileSync(path.join(outputDir,packFilename),"utf8")) as EvidencePackV2;
          return [{packFilename, topic:pack.topic, fetchedAt:pack.fetchedAt, count:pack.evidence.length,
            charts:seriesCharts(pack)}];
        } catch { return []; }
      }).sort((a,b) => b.fetchedAt.localeCompare(a.fetchedAt));
      const briefFile = readdirSync(outputDir).filter(f => /^\d{4}-\d{2}-\d{2}-brief(?:-v\d+)?\.md$/.test(f) && f.startsWith(date))
        .sort((a,b) => statSync(path.join(outputDir,b)).mtimeMs-statSync(path.join(outputDir,a)).mtimeMs)[0];
      return {date, items, saved, briefFile};
    },

    async formatDaily(body: Record<string,unknown>) {
      const date = isDateStr(body.date) ? body.date : shanghaiToday();
      const report = await productionDaily(date);
      const lines = ["# " + report.title, report.lead?.title, report.lead?.leadParagraph];
      for (const section of report.sections) {
        lines.push("## " + section.label);
        for (const item of section.items) {
          lines.push("### " + item.title, item.summary, item.sourceName);
        }
      }
      let filename = date + "-daily.md";
      for (let n = 2; existsSync(path.join(outputDir,filename));n++) filename = date+"-daily-v"+n+".md";
      const draft = await this.renderDraft({filename,markdown:lines.filter(Boolean).join("\n\n")});
      return {filename,...draft};
    },

    async graphView(body: Record<string,unknown>) {
      const args=graphArgs(body);
      const net=await productionGraph(args.category,args.entityType,body.refresh===true);
      const ids=new Set(net.relations.flatMap(r=>[r.source,r.target]));
      const nodes=net.entities.filter(n=>ids.has(n.id)).sort((a,b)=>b.mentionCount-a.mentionCount);
      const focus=graphFocus(net,"",args.entityId || nodes[0]?.id);
      const cfg=readPipelineConfig(rootDir);
      const cookie=cfg.EVSIR_BASE_URL.replace(/\/$/,"")===DAILY_ORIGIN ? cfg.EVSIR_COOKIE : "";
      const [sources,items]=focus ? await Promise.all([
        args.category ? [] : entitySources(focus,cookie).catch(()=>[]),
        new EvsirClient({baseUrl:DAILY_ORIGIN,timeoutMs:6000}).fetchItems7d(focus.root.name,"selected",20)
      ]) : [[],[]];
      const readings=focus ? relatedReadings(focus,items.filter(it=>!args.category || it.category===args.category || it.category?.key===args.category)) : [];
      return {categories,graphTypes,nodes:body.entityId ? undefined : nodes,entityCount:net.entities.length,
        edgeCount:net.relations.length,focus,slide:focus?.points.length ? graphSlide(focus) : null,sources,readings};
    },

    async series(body: Record<string,unknown>) {
      if(body.graphOnly) {
        const {focus,readings}=await this.graphView(body);
        if(!focus)throw Error("没有找到该实体");
        if(!readings.length)throw Error("近七天未找到同时提及关联实体的报道摘要，请尝试其他实体或筛选条件。");
        const cfg=readPipelineConfig(rootDir);
        if(!cfg.LLM_API_KEY)throw Error("请先在「平台与模型设置」配置大模型密钥，才能生成图谱解读。");
        const result=await llmCall(cfg)(graphAnalysisPrompt(focus,readings));
        return graphSeries(focus,readings,parseGraphAnalysis(result,readings));
      }
      if (isDateStr(body.dailyDate)) {
        const report = await productionDaily(body.dailyDate);
        const sections = report.sections.map((s:any) => {
          const item = s.items?.[0];
          return item ? "## "+s.label+"｜"+item.title+"\n\n"+item.summary+"（"+item.sourceName+"）" : "";
        });
        const md = ["# "+report.title, report.lead?.leadParagraph, ...sections].join("\n\n");
        return buildSeries(null,md);
      }
      const draft = body.filename ? safeDraftPath(String(body.filename)) : null;
      if (draft) return buildSeries(await refreshGraph(readPackJsonForDraft(draft)),readFileSync(draft,"utf8"));
      const topic = String(body.topic ?? "").trim();
      const packFile = path.basename(String(body.packFilename ?? ""));
      if (packFile.endsWith("-pack.json")) {
        const pack = JSON.parse(readFileSync(path.join(outputDir,packFile),"utf8")) as EvidencePackV2;
        if (topic && topic !== pack.topic) throw Error("选题与报道不匹配，请重新选题。");
        return buildSeries(await refreshGraph(selectEvidence(pack,Array.isArray(body.selectedEvidenceIds) ? body.selectedEvidenceIds.map(String) : undefined)));
      }
      if (!topic) throw Error("请先输入话题");
      const {cfg,client} = makeClient();
      const pack = await buildEvidencePackV2(client,{topic,storyId:String(body.storyId || ""),baseUrl:cfg.EVSIR_BASE_URL,
        ...graphArgs(body),days:body.storyId ? 7 : 30});
      const series = buildSeries(pack);
      const name = dateStamp()+"-"+slugify(topic)+"-series-pack.json";
      writeFileSync(path.join(outputDir,name), JSON.stringify(pack,null,2));
      return series;
    },

    async generateArticle(body: Record<string, unknown>) {
      const { cfg, client } = makeClient();
      const column = (body.column || "signal") as ColumnType;
      const topic = String(body.topic ?? "").trim() || (column === "digest" ? "本周新能源汽车核心信号" : "");
      const storyId = typeof body.storyId === "string" && body.storyId.trim() ? body.storyId.trim() : undefined;
      const thesis = typeof body.thesis === "string" && body.thesis.trim() ? body.thesis.trim() : undefined;
      const bannerStyle = (body.bannerStyle || cfg.WECHAT_BANNER_STYLE || "compact") as BannerStyle;
      const packFilename = typeof body.packFilename === "string" ? path.basename(body.packFilename) : "";
      const selectedEvidenceIds = Array.isArray(body.selectedEvidenceIds)
        ? body.selectedEvidenceIds.map(String)
        : undefined;

      if (!topic && !storyId) {
        throw new Error("请填写主题关键词，或在左侧点选一个推荐选题。");
      }
      if (!cfg.LLM_API_KEY) {
        throw new Error("尚未配置大模型密钥，请先到「平台与模型设置」填写。");
      }

      const base = `${dateStamp()}-${slugify(topic || storyId || column)}-${column}`;
      let prefix = base;

      // 证据包：优先复用审阅过的包（按勾选过滤），否则现拉 v2
      let pack: EvidencePackV2;
      const cachedPackPath = packFilename ? path.join(outputDir, packFilename) : "";
      if (cachedPackPath && existsSync(cachedPackPath)) {
        pack = JSON.parse(readFileSync(cachedPackPath, "utf8")) as EvidencePackV2;
      } else {
        pack = await buildEvidencePackV2(client, { topic, storyId, baseUrl: cfg.EVSIR_BASE_URL, ...graphArgs(body) });
      }
      if (packFilename && (!existsSync(cachedPackPath) || (topic && pack.topic !== topic))) {
        throw new Error("主题已变化，请重新拉取报道。");
      }
      pack = selectEvidence(pack, selectedEvidenceIds);
      if(packFilename) await refreshGraph(pack);
      const evidenceMarkdown = formatPackV2Markdown(pack, { forPrompt: true });
      for (let version = 2; existsSync(path.join(outputDir, prefix + "-prompt.txt")) || existsSync(path.join(outputDir, prefix + ".md")); version++) {
        prefix = base + "-v" + version;
      }
      const packMdFilename = `${prefix}-pack.md`;
      writeFileSync(path.join(outputDir, packMdFilename), evidenceMarkdown, "utf8");
      writeFileSync(path.join(outputDir, `${prefix}-pack.json`), JSON.stringify(pack, null, 2), "utf8");

      const prompt = buildEditorialPrompt({
        column,
        topic: topic || storyId || "本周行业信号",
        thesis,
        evidenceMarkdown,
      });
      writeFileSync(
        path.join(outputDir, `${prefix}-prompt.txt`),
        `[SYSTEM]\n${prompt.system}\n\n[USER]\n${prompt.user}`,
        "utf8",
      );

      const llmRes = await callChatModel(
        {
          baseUrl: cfg.LLM_API_BASE_URL,
          apiKey: cfg.LLM_API_KEY,
          model: cfg.LLM_MODEL,
          temperature: Number(cfg.LLM_TEMPERATURE || 0.7),
          enableThinking: cfg.LLM_ENABLE_THINKING === "false" ? false : undefined,
        },
        [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user },
        ],
      );

      const articleContent = llmRes.content;

      const mdFilename = `${prefix}.md`;
      writeFileSync(path.join(outputDir, mdFilename), articleContent, "utf8");
      patchMeta(mdFilename, { status: "待主理人改", thesis: thesis ?? "" });

      // 成稿核查：报告落盘并随响应返回，编辑器旁直接展示（含通读校对）
      const verify = await withLlmProofread(cfg, articleContent, verifyDraft(articleContent, evidenceMarkdown));
      writeFileSync(
        path.join(outputDir, `${prefix}-verify.md`),
        formatVerifyMarkdown(verify, mdFilename),
        "utf8",
      );

      const renderOpts = {
        title: "",
        markdown: articleContent,
        columnLabel: prompt.columnLabel,
        bannerStyle,
        bannerDir,
        sourceUrl: cfg.EVSIR_BASE_URL,
        sourceMap: evidenceSourceMap(pack),
        sourceNames: packSourceNames(pack),
      };
      const fullHtml = await buildWechatPreviewHtmlAsync(renderOpts);
      writeFileSync(path.join(outputDir, `${prefix}-wechat.html`), fullHtml, "utf8");
      const rendered = await buildWechatArticleFragmentAsync(renderOpts);
      const channels = saveChannels(mdFilename, articleContent, {
        topic,
        columnLabel: WORKFLOW_COLUMN_LABELS[column as WorkflowColumn] ?? prompt.columnLabel,
        sourceNames: packSourceNames(pack),
        sourceMap: evidenceSourceMap(pack),
      });

      return {
        filename: mdFilename,
        channels,
        packFilename: packMdFilename,
        markdown: cleanReaderMarkdown(articleContent, { sourceMap: evidenceSourceMap(pack), keepStructure: true }),
        evidenceMarkdown,
        wordCount: countArticleWords(articleContent),
        images: pack.images ?? [],
        ...cleanTitles(articleContent, rendered),
        fragmentHtml: rendered.fragmentHtml,
        model: llmRes.model,
        usage: llmRes.usage,
        status: "待主理人改" as DraftStatus,
        thesis: thesis ?? "",
        verify: { summary: verify.summary, findings: verify.findings },
      };
    },

    /** 对已有草稿重跑核查（草稿 + 同名证据包） */
    verifyDraftFile(body: Record<string, unknown>) {
      const filename = typeof body.filename === "string" ? body.filename : "";
      const draftPath = filename ? safeDraftPath(filename) : null;
      if (!draftPath || !existsSync(draftPath)) throw new Error("找不到该草稿文件");
      const packPath = draftPath.replace(/\.md$/, "-pack.md");
      if (!existsSync(packPath)) throw new Error("该草稿没有配套证据包，无法核查");
      const report = verifyDraft(readFileSync(draftPath, "utf8"), readFileSync(packPath, "utf8"));
      writeFileSync(
        draftPath.replace(/\.md$/, "-verify.md"),
        formatVerifyMarkdown(report, path.basename(draftPath)),
        "utf8",
      );
      return { filename: path.basename(draftPath), summary: report.summary, findings: report.findings };
    },

    /** 品牌图卡预览：生成自包含 HTML 落盘并返回，UI 用 iframe 预览、可下载 */
    async buildCard(body: Record<string, unknown>) {
      const { cfg, client } = makeClient();
      const topic = String(body.topic ?? "").trim();
      if (!topic) throw new Error("请先填写主题关键词，再生成图卡。");
      const card = await buildBrandCard(client, { topic, baseUrl: cfg.EVSIR_BASE_URL });
      const filename = `${dateStamp()}-${slugify(topic)}-card.html`;
      writeFileSync(path.join(outputDir, filename), card.html, "utf8");
      return {
        filename,
        html: card.html,
        trendName: card.trendName,
        numbersUsed: card.numbersUsed,
        relationsUsed: card.relationsUsed,
      };
    },

    async renderDraft(body: Record<string, unknown>) {
      const cfg = readPipelineConfig(rootDir);
      const filename = typeof body.filename === "string" ? body.filename : "";
      const bannerStyle = (body.bannerStyle || cfg.WECHAT_BANNER_STYLE || "compact") as BannerStyle;
      const target = filename ? safeDraftPath(filename) : null;
      const pack = target ? readPackJsonForDraft(target) : null;
      const sourceMap = pack ? evidenceSourceMap(pack) : undefined;
      // 三改位合并进正文：标题替换、开头插入；主张句存元数据不进正文
      // 勾选的信源配图插入指定位置；读者面清洗残留编号/内部术语后落盘
      const selectedImages = Array.isArray(body.selectedImages) ? (body.selectedImages as SelectedImage[]) : [];
      const markdown = cleanReaderMarkdown(
        insertSelectedImages(
          applyThreeEdits(String(body.markdown ?? ""), {
            title: typeof body.title === "string" ? body.title : undefined,
            lead: typeof body.lead === "string" ? body.lead : undefined,
          }),
          selectedImages,
        ),
        { sourceMap, keepStructure: true },
      );

      if (body.previewOnly === true) {
        return buildWechatArticleFragment({ title: "", markdown, bannerStyle, bannerDir, imageDataUris: await draftImages(markdown, true),
          sourceUrl: cfg.EVSIR_BASE_URL, sourceMap, sourceNames: packSourceNames(pack) });
      }
      const imageDataUris = await draftImages(markdown);
      if (target) {
        writeFileSync(target, markdown, "utf8");
        const fullHtml = await buildWechatPreviewHtmlAsync({
          title: "", imageDataUris,
          markdown,
          bannerStyle,
          bannerDir,
          sourceUrl: cfg.EVSIR_BASE_URL,
          sourceMap,
          sourceNames: packSourceNames(pack),
        });
        writeFileSync(target.replace(/\.md$/, "-wechat.html"), fullHtml, "utf8");
        patchMeta(filename, {
          ...(typeof body.thesis === "string" ? { thesis: body.thesis } : {}),
          ...(typeof body.title === "string" ? { title: body.title } : {}),
          ...(typeof body.lead === "string" ? { lead: body.lead } : {}),
        });
      }

      const rendered = await buildWechatArticleFragmentAsync({
        title: "", imageDataUris,
        markdown,
        bannerStyle,
        bannerDir,
        sourceUrl: cfg.EVSIR_BASE_URL,
        sourceMap,
        sourceNames: packSourceNames(pack),
      });
      // 精修保存后渠道版本同步刷新（小红书/头条号文案跟随最新正文）
      const channels = target
        ? saveChannels(filename, markdown, {
            topic: readMeta()[path.basename(filename)]?.topic,
            sourceNames: packSourceNames(pack),
            sourceMap,
          })
        : undefined;
      return {
        markdown,
        channels,
        fragmentHtml: rendered.fragmentHtml,
        wordCount: countArticleWords(markdown),
        ...cleanTitles(markdown, rendered),
      };
    },

    /** 可选信源配图列表：按证据包文件或草稿配套包取 */
    listImages(body: Record<string, unknown>) {
      const packFilename = typeof body.packFilename === "string" ? path.basename(body.packFilename) : "";
      const filename = typeof body.filename === "string" ? body.filename : "";
      let pack: EvidencePackV2 | null = null;
      if (packFilename.endsWith(".json")) {
        const p = path.join(outputDir, packFilename);
        if (existsSync(p)) {
          try { pack = JSON.parse(readFileSync(p, "utf8")) as EvidencePackV2; } catch { pack = null; }
        }
      } else if (filename) {
        const draftPath = safeDraftPath(filename);
        if (draftPath) pack = readPackJsonForDraft(draftPath);
      }
      if (!pack) throw new Error("找不到证据包，无法列出配图（先拉证据包或打开带包的草稿）");
      return { images: pack.images ?? [] };
    },

    listDrafts() {
      if (!existsSync(outputDir)) return { drafts: [] };
      const meta = readMeta();
      const drafts = readdirSync(outputDir)
        .filter(
          (f) =>
            f.endsWith(".md") &&
            !f.endsWith("-pack.md") &&
            !f.endsWith("-radar.md") &&
            !f.endsWith("-verify.md") &&
            !f.endsWith("-select.md"),
        )
        .map((name) => {
          const full = path.join(outputDir, name);
          const stat = statSync(full);
          const title = extractArticleBody(readFileSync(full, "utf8")).title.replace(/\*\*/g, "");
          return {
            name,
            title,
            updatedAt: stat.mtime.toISOString(),
            size: stat.size,
            status: meta[name]?.status ?? "草稿",
            column: meta[name]?.column ?? "",
            queueDate: meta[name]?.queueDate ?? "",
            topic: meta[name]?.topic ?? "",
            hasChannels: existsSync(path.join(outputDir, name.replace(/\.md$/, "-channels.json"))),
          };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { drafts, statuses: DRAFT_STATUSES };
    },

    updateDraftStatus(body: Record<string, unknown>) {
      const name = typeof body.name === "string" ? path.basename(body.name) : "";
      const status = String(body.status ?? "") as DraftStatus;
      if (!name.endsWith(".md") || !DRAFT_STATUSES.includes(status)) {
        throw new Error("状态参数不合法");
      }
      const meta = patchMeta(name, { status });
      const entry = readWorkflowState(outputDir).entries.find(e => e.filename === name);
      if (entry) upsertQueueEntry(outputDir,{date:entry.date,column:entry.column,
        status:status === "已发布" || status === "可发布" ? status : "已生成待确认"});
      return { ok: true, name, status: meta.status };
    },

    async getDraft(name: string) {
      const fullPath = safeDraftPath(name);
      if (!fullPath || !existsSync(fullPath)) return null;
      const cfg = readPipelineConfig(rootDir);
      const rawMarkdown = readFileSync(fullPath, "utf8");
      const packPath = fullPath.replace(/\.md$/, "-pack.md");
      const evidenceMarkdown = existsSync(packPath) ? readFileSync(packPath, "utf8") : "";
      const pack = readPackJsonForDraft(fullPath);
      const sourceMap = pack ? evidenceSourceMap(pack) : evidenceSourceMapFromMarkdown(evidenceMarkdown);
      // 存量旧稿打开即清洗：编辑器与预览都不出现证据编号/内部术语（文件本身不改，保存时落清洗版）
      const briefMatch=path.basename(fullPath).match(/^(\d{4}-\d{2}-\d{2})-brief(?:-v\d+)?\.md$/);
      const markdown = cleanReaderMarkdown(briefMatch ? normalizeBriefTitle(rawMarkdown,briefMatch[1]) : rawMarkdown, { sourceMap, keepStructure: true });
      let briefImages:ReturnType<typeof briefImagesFromReport>=[];
      if(briefMatch) {
        const sidecar=fullPath.replace(/\.md$/, "-items.json");
        let saved:any[]=[];
        try { if(existsSync(sidecar))saved=JSON.parse(readFileSync(sidecar,"utf8")); } catch {}
        const promptPath=fullPath.replace(/\.md$/, "-prompt.txt");
        const context=rawMarkdown+"\n"+(existsSync(promptPath)?readFileSync(promptPath,"utf8"):"");
        try {briefImages=briefImagesFromReport(await productionDaily(briefMatch[1]),saved.map(x=>x.id),context);}
        catch {briefImages=saved.filter(x=>x.url).map(x=>({url:x.url,sourceName:x.sourceName,sourceUrl:x.sourceUrl,title:x.title,evidenceId:x.id}));}
      }
      const imageDataUris = await draftImages(markdown);
      const rendered = await buildWechatArticleFragmentAsync({
        title: "", imageDataUris,
        markdown,
        bannerStyle: cfg.WECHAT_BANNER_STYLE,
        bannerDir,
        sourceUrl: cfg.EVSIR_BASE_URL,
        sourceMap,
        sourceNames: packSourceNames(pack),
      });
      const meta = readMeta()[path.basename(fullPath)];
      // 有证据包就现算核查（含通读校对），打开草稿即见报告
      const verify = evidenceMarkdown ? verifyDraft(rawMarkdown, evidenceMarkdown) : undefined;
      return {
        filename: path.basename(fullPath),
        markdown,
        channels: await loadChannels(path.basename(fullPath)),
        evidenceMarkdown,
        wordCount: countArticleWords(markdown),
        images: [
          ...(pack?.images ?? []).map(img => ({ ...img, thumbnail: imageDataUris[img.url] })),
          ...briefImages.map(img => ({...img,thumbnail:imageDataUris[img.url]})),
          ...Object.entries(imageDataUris).filter(([url]) => url.startsWith("asset:")).map(([url, thumbnail]) =>
            ({ url, thumbnail, sourceName: "EVSir", title: "本地图表" })),
        ],
        status: meta?.status ?? "草稿",
        thesis: meta?.thesis ?? "",
        lead: meta?.lead ?? "",
        verify: verify ? { summary: verify.summary, findings: verify.findings } : undefined,
        fragmentHtml: rendered.fragmentHtml,
        ...cleanTitles(markdown, rendered),
      };
    },

    /* ---------- 自动工作流：五栏目周期 + 今日待发队列 ---------- */

    /** 今日待发队列：到期栏目 + 逾期保留 + 各栏目话题推荐 + 未来7天排期 + 最近完成 */
    async fetchQueue(dateParam?: string) {
      const date = isDateStr(dateParam) ? dateParam : shanghaiToday();
      const config = readWorkflowConfig(outputDir);
      const state = readWorkflowState(outputDir);
      const items = queueForDate(config, state, date);

      // 话题推荐：三指标推荐单（信号/图谱/小绿书）+ 近7天趋势榜（周期榜）+ 日报必读（简报）
      // 拉取失败不阻断队列本身，推荐区标注错误即可
      let recommendations: Record<string, unknown[]> = {};
      let recommendationsError = "";
      let desk: Record<string, unknown> = {};
      try {
        const { client } = makeClient();
        const [inputs, report] = await Promise.all([client.fetchSelectInputs(), productionDaily(date).catch((err) => {desk.dailyError = err.message;return null;})]);
        const trends = scoreTrends(inputs.trends);
        const hot = scoreHotStories(inputs.hotEntries);
        const graph = scoreGraphEntities(inputs.entities, inputs.relations);
        const candidates = buildCandidates({ trends, hot, graph, hotTopics: inputs.hotTopics });
        desk = { ...desk, hot: hot.slice(0,12), candidates: candidates.slice(0,12), graph:graph.slice(0,15),
          trends: trends.slice(0,15).map(t => ({...t, dailyCounts:inputs.trends.find((r:any) => r.name === t.name)?.dailyCounts || []})),
          fetchedAt:inputs.fetchedAt };
        const byColumn = (col: "signal" | "graph") =>
          [...candidates]
            .sort(
              (a, b) =>
                Number(b.suggestedColumn === col) - Number(a.suggestedColumn === col) ||
                b.totalScore - a.totalScore,
            )
            .slice(0, 5)
            .map((c) => ({
              topic: c.topic,
              totalScore: c.totalScore,
              hits: c.hits,
              suggestedColumn: c.suggestedColumn,
              evidence: c.evidence,
            }));
        recommendations = {
          signal: byColumn("signal"),
          graph: byColumn("graph"),
          cards: candidates.slice(0, 5).map((c) => ({
            topic: c.topic,
            totalScore: c.totalScore,
            hits: c.hits,
            suggestedColumn: c.suggestedColumn,
            evidence: c.evidence,
          })),
          digest: trends.slice(0, 8).map((t) => ({
            topic: t.name,
            evidence: [`近7日 ${t.last7} 条 vs 前7日 ${t.prev7} 条（${t.growth}×，${t.direction}）`],
          })),
        };
        try {

          if (report) {
            const brief = buildDailyBrief({
              report,
              baseUrl: DAILY_ORIGIN,
              hotStoryIds: new Set(inputs.hotEntries.map((e: any) => String(e.story?.publicId ?? "")).filter(Boolean)),
              trendNames: trends.map((t) => t.name),
              hotTopicNames: inputs.hotTopics.map((t: any) => String(t.name)),
            });
            desk.daily = {key: report.key, title:report.title, lead:report.lead, generatedAt:report.generatedAt,
              sections:report.sections.map((section:any) => ({label:section.label,items:section.items.map((item:any) => ({
                title:item.title,summary:item.summary,sourceName:item.sourceName,storyId:item.storyPublicId,
                url:DAILY_ORIGIN+"/items/"+encodeURIComponent(item.itemId)
              }))}))};
            recommendations.brief = brief.must.map((i) => ({
              topic: i.title,
              sourceName: i.sourceName,
              score: i.score,
              siteUrl: i.siteUrl,
              evidence: [`${i.sourceName} · ${i.section} · 重要性分 ${i.score}`],
            }));
          }
        } catch {
          recommendations.brief = [];
        }
      } catch (err) {
        recommendationsError = err instanceof Error ? err.message : String(err);
      }

      return {
        date,
        weekday: weekdayLabel(date),
        today: shanghaiToday(),
        config,
        items: items.map((item) => ({ ...item, recommendations: recommendations[item.column] ?? [] })),
        recommendationsError, desk,
        preview: schedulePreview(config, state, date, 7),
        recent: recentCompleted(state, 10).map((e) => ({
          ...e,
          label: WORKFLOW_COLUMN_LABELS[e.column],
        })),
      };
    },

    /**
     * 队列一键生成：点选话题（+可选主张）→ 拉证据包 → 生成成稿 → 自动保存稿件箱
     * 并挂到队列（周期日期+栏目），状态「已生成待确认」。绝不自动发布。
     */
    async workflowGenerate(body: Record<string, unknown>) {
      const column = String(body.column ?? "") as WorkflowColumn;
      if (!WORKFLOW_COLUMNS.includes(column)) throw new Error("栏目参数不合法");
      const date = isDateStr(body.date) ? body.date : shanghaiToday();
      const topic = String(body.topic ?? "").trim();
      const thesis = typeof body.thesis === "string" && body.thesis.trim() ? body.thesis.trim() : undefined;

      let filename = "";
      let draft: Record<string, unknown> = {};

      if (column === "brief") {
        const res = await this.generateBrief({ date });
        filename = res.filename;
        draft = res as unknown as Record<string, unknown>;
      } else {
        const effectiveTopic = topic || (column === "digest" ? "本周新能源汽车核心信号" : "");
        if (!effectiveTopic) throw new Error("请先点选推荐话题，或手动填写主题。");
        const res = await this.generateArticle({ column, topic: effectiveTopic, thesis, storyId:body.storyId,packFilename:body.packFilename,...graphArgs(body) });
        filename = res.filename;
        draft = res as unknown as Record<string, unknown>;
      }

      patchMeta(filename, {
        status: "待主理人改",
        column,
        queueDate: date,
        topic: topic || (column === "brief" ? "日报简报" : "本周新能源汽车核心信号"),
        ...(thesis ? { thesis } : {}),
      });
      const entry = upsertQueueEntry(outputDir, {
        date,
        column,
        status: "已生成待确认",
        topic: topic || undefined,
        thesis,
        filename,
        cardFilename: undefined,
      });
      return { entry, filename, draft };
    },

    /** 队列状态标记：ready=可发布 / published=标记已发布（主理人手动发表后点）/ pending=退回待确认 */
    workflowMark(body: Record<string, unknown>) {
      const column = String(body.column ?? "") as WorkflowColumn;
      if (!WORKFLOW_COLUMNS.includes(column)) throw new Error("栏目参数不合法");
      const date = isDateStr(body.date) ? body.date : shanghaiToday();
      const action = String(body.action ?? "");
      const statusMap: Record<string, { queue: QueueStatus; draft: DraftStatus }> = {
        ready: { queue: "可发布", draft: "可发布" },
        published: { queue: "已发布", draft: "已发布" },
        pending: { queue: "已生成待确认", draft: "待主理人改" },
      };
      const mapped = statusMap[action];
      if (!mapped) throw new Error("标记动作不合法（ready / published / pending）");
      const state = readWorkflowState(outputDir);
      const existing = state.entries.find((e) => e.date === date && e.column === column);
      if (!existing?.filename && action !== "pending") {
        throw new Error("该栏目尚未生成稿件，不能标记可发布/已发布");
      }
      const entry = upsertQueueEntry(outputDir, { date, column, status: mapped.queue });
      if (entry.filename) patchMeta(entry.filename, { status: mapped.draft });
      return { entry };
    },

    /** 更新五栏目发布周期配置（频次/锚点日/周几） */
    updateWorkflowConfig(body: Record<string, unknown>) {
      const current = readWorkflowConfig(outputDir);
      const next: WorkflowConfig = {
        startDate: isDateStr(body.startDate) ? body.startDate : current.startDate,
        columns: { ...current.columns },
      };
      const cols = (body.columns ?? {}) as Record<string, unknown>;
      for (const col of WORKFLOW_COLUMNS) {
        if (cols[col] && typeof cols[col] === "object") {
          next.columns[col] = cols[col] as WorkflowConfig["columns"][WorkflowColumn];
        }
      }
      return { config: saveWorkflowConfig(outputDir, next) };
    },

    /** 稿件多渠道版本（公众号文件 / 小红书文案 / 头条号版 / 图卡文件） */
    async getChannels(body: Record<string, unknown>) {
      const filename = typeof body.filename === "string" ? body.filename : "";
      if (!filename) throw new Error("请指定稿件文件名");
      return loadChannels(filename);
    },
  };
}
