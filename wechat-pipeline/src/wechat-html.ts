import { normalizeTitle } from "./article.ts";
// 将 Markdown 渲染为微信公众号后台可直接粘贴的 inline-style HTML。
// 头尾固定套用模板图 assets/top.png（1200×260）与 assets/bottom.png（1200×250），
// 原样 base64 内嵌、不裁剪不改色，五栏目公众号版与存量稿 render 全部一致。

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cleanReaderMarkdown } from "./article.ts";

/** @deprecated 头尾已固定为 assets/top.png + assets/bottom.png，样式参数保留兼容、忽略 */
export type BannerStyle = "compact" | "full" | "horizontal" | "yellow";

export interface WechatRenderOptions {
  title: string;
  markdown: string;
  columnLabel?: string;
  /** @deprecated 固定模板，忽略 */
  bannerStyle?: BannerStyle;
  /** @deprecated 固定模板，忽略 */
  bannerDir?: string;
  sourceUrl?: string;
  /** 证据编号→信源名：读者面清洗残留 [E#] 时转自然归因 */
  sourceMap?: Record<string, string>;
  /** 所引信源名清单：文末数据来源行 */
  sourceNames?: string[];
  /** 预抓取的配图 data URI（url→dataURI；null=抓取失败，出占位提示不静默丢图） */
  imageDataUris?: Record<string, string | null>;
}

const ASSETS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "assets");
const templateCache = new Map<string, string | null>();

function loadTemplateDataUri(filename: "top.png" | "bottom.png"): string | null {
  if (!templateCache.has(filename)) {
    const fullPath = path.join(ASSETS_DIR, filename);
    templateCache.set(
      filename,
      existsSync(fullPath) ? `data:image/png;base64,${readFileSync(fullPath).toString("base64")}` : null,
    );
  }
  return templateCache.get(filename) ?? null;
}

function templateImgHtml(filename: "top.png" | "bottom.png", alt: string, margin: string): string {
  const uri = loadTemplateDataUri(filename);
  if (!uri) return "";
  return `<section style="width:100%;margin:${margin};padding:0;line-height:0;"><img src="${uri}" alt="${alt}" width="100%" data-w="1200" data-ratio="${filename === "top.png" ? 260 / 1200 : 250 / 1200}" style="display:block;width:100% !important;max-width:100% !important;height:auto !important;margin:0;padding:0;"/></section>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInline(text: string): string {
  let out = escapeHtml(text);
  // 链接 [text](url)
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,
    `<span style="color:#1D4ED8;border-bottom:1px solid #93C5FD;">$1</span>`,
  );
  // 粗体 **text**
  out = out.replace(/\*\*([^*]+)\*\*/g, `<strong style="color:#0F172A;font-weight:700;">$1</strong>`);
  // 行内代码 `code`
  out = out.replace(
    /`([^`]+)`/g,
    `<code style="background:#F1F5F9;color:#1E293B;padding:2px 5px;border-radius:3px;font-size:13px;font-family:Menlo,Consolas,monospace;">$1</code>`,
  );
  return out;
}

function parseTable(lines: string[]): string {
  const rows = lines
    .map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()))
    .filter((cells, idx) => !(idx === 1 && cells.every((c) => /^:?-+:?$/.test(c))));

  if (rows.length === 0) return "";
  const [header, ...body] = rows;

  const ths = header
    .map(
      (cell) =>
        `<th style="padding:10px 12px;background:#0F172A;color:#FFFFFF;font-size:13px;font-weight:600;text-align:left;border:1px solid #1E293B;">${renderInline(cell)}</th>`,
    )
    .join("");

  const trs = body
    .map((row, rIdx) => {
      const bg = rIdx % 2 === 0 ? "#FFFFFF" : "#F8FAFC";
      const tds = row
        .map(
          (cell) =>
            `<td style="padding:9px 12px;background:${bg};color:#334155;font-size:13px;line-height:1.6;border:1px solid #E2E8F0;vertical-align:top;">${renderInline(cell)}</td>`,
        )
        .join("");
      return `<tr>${tds}</tr>`;
    })
    .join("");

  return `<section style="margin:20px 0;overflow-x:auto;"><table style="width:100%;border-collapse:collapse;border-spacing:0;border:1px solid #E2E8F0;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></section>`;
}

/** 剥离“备选标题”区域，提取正文用于公众号排版 */
export function extractArticleBody(markdown: string): { title: string; candidateTitles: string[]; bodyMarkdown: string } {
  const lines = normalizeTitle(markdown).split(/\r?\n/);
  const candidateTitles: string[] = [];
  let inCandidates = false;
  let mainTitle = "";
  const bodyLines: string[] = [];
  let bodyStarted = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!bodyStarted && /^##\s*备选.*标题/.test(trimmed)) {
      inCandidates = true;
      continue;
    }
    if (!bodyStarted && /^#\s+/.test(trimmed)) {
      inCandidates = false;
      mainTitle = trimmed.replace(/^#\s+/, "").trim();
      bodyStarted = true;
      continue;
    }
    if (inCandidates) {
      if (trimmed) candidateTitles.push(trimmed.replace(/^(?:\d+[.、)]\s*|[-*]\s+)/, "").trim());
      continue;
    }
    if (bodyStarted) {
      bodyLines.push(line);
    }
  }

  if (!bodyStarted) {
    return { title: mainTitle || "EVSir 产业情报观察", candidateTitles, bodyMarkdown: markdown };
  }
  return { title: mainTitle || "EVSir 产业情报观察", candidateTitles, bodyMarkdown: bodyLines.join("\n").trim() };
}

const IMAGE_LINE_RE = /^!\[([^\]]*)\]\((https?:\/\/[^)\s]+|asset:[a-f0-9]{64})\)\s*$/;

export function extractMarkdownImageUrls(markdown: string): string[] {
  return [...new Set([...String(markdown ?? "").matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+|asset:[a-f0-9]{64})\)/g)].map((m) => m[1]!))];
}

function renderImageBlock(alt: string, url: string, caption: string, imageDataUris?: Record<string, string | null>): string {
  const dataUri = imageDataUris ? imageDataUris[url] : undefined;
  const captionHtml = caption
    ? `<p style="margin:6px 0 0;font-size:12px;color:#94A3B8;text-align:center;line-height:1.6;">${renderInline(caption)}</p>`
    : "";
  if (dataUri === null) {
    return `<section style="margin:18px 0;padding:16px;background:#FFFBEB;border:1px dashed #F59E0B;border-radius:6px;text-align:center;"><p style="margin:0;font-size:13px;color:#92400E;line-height:1.7;">配图加载失败（${escapeHtml(alt || "信源配图")}），请手动打开原图后插入：<br/>${escapeHtml(url)}</p>${captionHtml}</section>`;
  }
  const src = dataUri ?? url;
  return `<section style="margin:18px 0;text-align:center;"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" style="max-width:100%;height:auto;display:block;margin:0 auto;border-radius:6px;"/>${captionHtml}</section>`;
}

export function markdownToWechatBodyHtml(markdown: string, imageDataUris?: Record<string, string | null>): string {
  const lines = normalizeTitle(markdown).split(/\r?\n/);
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // 信源配图块：![图源：X](url) + 可选下一行图源标注
    const imgMatch = trimmed.match(IMAGE_LINE_RE);
    if (imgMatch) {
      let caption = "";
      const next = (lines[i + 1] ?? "").trim().replace(/^\*|\*$/g, "");
      if (/^图源：/.test(next)) {
        caption = next;
        i++;
      } else if (imgMatch[1]) {
        caption = imgMatch[1];
      }
      blocks.push(renderImageBlock(imgMatch[1]!, imgMatch[2]!, caption, imageDataUris));
      i++;
      continue;
    }

    // 分隔线
    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push(`<section style="margin:24px 0;border-top:1px dashed #CBD5E1;"></section>`);
      i++;
      continue;
    }

    // Markdown 表格
    if (trimmed.startsWith("|") && i + 1 < lines.length && lines[i + 1]!.trim().startsWith("|")) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith("|")) {
        tableLines.push(lines[i]!);
        i++;
      }
      blocks.push(parseTable(tableLines));
      continue;
    }

    // H1（如正文里仍有）
    if (/^#\s+/.test(trimmed)) {
      const text = trimmed.replace(/^#\s+/, "");
      blocks.push(
        `<h1 style="margin:24px 0 14px;font-size:21px;font-weight:700;color:#0F172A;line-height:1.4;">${renderInline(text)}</h1>`,
      );
      i++;
      continue;
    }

    // H2：克莱因蓝竖条章节标题
    if (/^##\s+/.test(trimmed)) {
      const text = trimmed.replace(/^##\s+/, "");
      blocks.push(
        `<h2 style="margin:28px 0 14px;padding-left:12px;border-left:4px solid #1D4ED8;font-size:17px;font-weight:700;color:#0F172A;line-height:1.45;">${renderInline(text)}</h2>`,
      );
      i++;
      continue;
    }

    // H3
    if (/^###\s+/.test(trimmed)) {
      const text = trimmed.replace(/^###\s+/, "");
      blocks.push(
        `<h3 style="margin:20px 0 10px;font-size:15px;font-weight:700;color:#1D4ED8;line-height:1.5;">${renderInline(text)}</h3>`,
      );
      i++;
      continue;
    }

    // 引用块
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith(">")) {
        quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        `<blockquote style="margin:18px 0;padding:12px 16px;background:#F8FAFC;border-left:3px solid #1D4ED8;color:#475569;font-size:14px;line-height:1.75;">${quoteLines.map(renderInline).join("<br/>")}</blockquote>`,
      );
      continue;
    }

    // 无序列表
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(/^[-*+]\s+/, ""));
        i++;
      }
      const lis = items
        .map(
          (item) =>
            `<li style="margin:8px 0;color:#334155;font-size:15px;line-height:1.8;">${renderInline(item)}</li>`,
        )
        .join("");
      blocks.push(`<ul style="margin:14px 0;padding-left:20px;">${lis}</ul>`);
      continue;
    }

    // 有序列表
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(/^\d+\.\s+/, ""));
        i++;
      }
      const lis = items
        .map(
          (item) =>
            `<li style="margin:8px 0;color:#334155;font-size:15px;line-height:1.8;">${renderInline(item)}</li>`,
        )
        .join("");
      blocks.push(`<ol style="margin:14px 0;padding-left:22px;">${lis}</ol>`);
      continue;
    }

    // 普通段落
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !/^(#{1,3}\s|>|[-*+]\s|\d+\.\s|\||[-*_]{3,}|!\[)/.test(lines[i]!.trim())
    ) {
      paraLines.push(lines[i]!.trim());
      i++;
    }
    if (!paraLines.length) paraLines.push(lines[i++]!.trim());
    blocks.push(
      `<p style="margin:0 0 16px;color:#1E293B;font-size:15px;line-height:1.85;letter-spacing:0.4px;text-align:justify;">${renderInline(paraLines.join(" "))}</p>`,
    );
  }

  return blocks.join("\n");
}


/**
 * 小红书/头条渠道版富文本：不用 CSS 撑版式（两家编辑器粘贴时剥样式，
 * margin 撑的段距会全丢、段落压成一坨）。每块独立 <p>，块间插空段落
 * <p><br></p> 形成真实空行；图片用原始 https URL 作 src（base64 内嵌
 * 会被小红书编辑器剥离，URL 粘贴时由平台抓取转存；代价是签名链接
 * 过期后失效，故复制后应尽快粘贴，纯文本版另留图源标注行兜底）。
 */
export function markdownToChannelHtml(markdown: string): string {
  const lines = normalizeTitle(markdown).split(/\r?\n/);
  const blocks: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i]!.trim();
    if (!trimmed) {
      i++;
      continue;
    }
    const imgMatch = trimmed.match(IMAGE_LINE_RE);
    if (imgMatch) {
      let caption = "";
      const next = (lines[i + 1] ?? "").trim().replace(/^\*|\*$/g, "");
      if (/^图源：/.test(next)) {
        caption = next;
        i++;
      } else if (imgMatch[1]) {
        caption = imgMatch[1];
      }
      blocks.push(
        `<p><img src="${escapeHtml(imgMatch[2]!)}" alt="${escapeHtml(imgMatch[1]!)}" style="max-width:100%;height:auto;"/></p>` +
          (caption ? `<p>${renderInline(caption)}</p>` : ""),
      );
      i++;
      continue;
    }
    if (/^[-*_]{3,}$/.test(trimmed)) {
      i++;
      continue;
    }
    if (trimmed.startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith("|")) {
        const row = lines[i]!.trim();
        if (!/^\|?[\s:|-]+\|?$/.test(row)) {
          rows.push(row.replace(/^\||\|$/g, "").split("|").map((c) => c.trim()).filter(Boolean).join("｜"));
        }
        i++;
      }
      for (const row of rows) blocks.push(`<p>${renderInline(row)}</p>`);
      continue;
    }
    const heading = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (heading) {
      blocks.push(`<p><strong>${renderInline(heading[1]!)}</strong></p>`);
      i++;
      continue;
    }
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith(">")) {
        quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(`<p>${quoteLines.map(renderInline).join("<br/>")}</p>`);
      continue;
    }
    if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      while (i < lines.length && (/^[-*+]\s+/.test(lines[i]!.trim()) || /^\d+\.\s+/.test(lines[i]!.trim()))) {
        const item = lines[i]!.trim().replace(/^[-*+]\s+/, "· ").replace(/^\d+\.\s+/, (m) => m);
        blocks.push(`<p>${renderInline(item)}</p>`);
        i++;
      }
      continue;
    }
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !/^(#{1,6}\s|>|[-*+]\s|\d+\.\s|\||[-*_]{3,}|!\[)/.test(lines[i]!.trim())
    ) {
      paraLines.push(lines[i]!.trim());
      i++;
    }
    if (!paraLines.length) paraLines.push(lines[i++]!.trim());
    blocks.push(`<p>${renderInline(paraLines.join(" "))}</p>`);
  }
  return blocks.join("\n<p><br></p>\n");
}

/** 组装读者面文章：top.png 通栏图 + 正文 + 数据来源文字清单 + bottom.png 通栏图 */
function buildArticleSection(opts: WechatRenderOptions): { title: string; candidateTitles: string[]; sectionHtml: string } {
  const { title, candidateTitles, bodyMarkdown } = extractArticleBody(opts.markdown);
  const finalTitle = opts.title || title;
  const cleanedBody = cleanReaderMarkdown(bodyMarkdown, { sourceMap: opts.sourceMap });
  const bodyHtml = markdownToWechatBodyHtml(cleanedBody, opts.imageDataUris);
  const sourceLine = `数据来源：EVSir（evsir.vip）${opts.sourceNames?.length ? `，参考信源：${escapeHtml(opts.sourceNames.join("、"))}` : ""}。`;
  const sectionHtml = `<section id="wechat-article-body" style="font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;max-width:100%;word-break:break-word;">
      ${templateImgHtml("top.png", "EVSir 顶部通栏", "0 0 22px")}
      ${bodyHtml}
      <p style="margin:26px 0 18px;font-size:12px;color:#64748B;line-height:1.7;">${escapeHtml(sourceLine)}</p>
      ${templateImgHtml("bottom.png", "EVSir 底部通栏", "0")}
    </section>`;
  return { title: finalTitle, candidateTitles, sectionHtml };
}

export function buildWechatArticleFragment(opts: WechatRenderOptions): {
  title: string;
  candidateTitles: string[];
  fragmentHtml: string;
} {
  const { title, candidateTitles, sectionHtml } = buildArticleSection(opts);
  return { title, candidateTitles, fragmentHtml: sectionHtml };
}

export function buildWechatPreviewHtml(opts: WechatRenderOptions): string {
  const { title: finalTitle, candidateTitles, sectionHtml } = buildArticleSection(opts);

  const candidatesHtml =
    candidateTitles.length > 0
      ? `<div class="meta-card"><strong>备选标题：</strong><ol>${candidateTitles.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ol></div>`
      : "";

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(finalTitle)} - EVSir 公众号排版预览</title>
  <style>
    body { margin: 0; padding: 24px 16px 64px; background: #F1F5F9; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif; color: #0F172A; }
    .toolbar { max-width: 680px; margin: 0 auto 16px; padding: 14px 18px; background: #0F172A; color: #FFFFFF; border-radius: 10px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .toolbar-title { font-size: 14px; font-weight: 600; }
    .toolbar-sub { font-size: 12px; color: #94A3B8; margin-top: 2px; }
    .btn { background: #2563EB; color: #FFFFFF; border: none; padding: 9px 16px; border-radius: 6px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .btn:hover { background: #1D4ED8; }
    .meta-card { max-width: 680px; margin: 0 auto 16px; padding: 14px 18px; background: #FFFFFF; border-radius: 10px; font-size: 13px; color: #334155; box-shadow: 0 1px 3px rgba(15,23,42,0.06); }
    .meta-card ol { margin: 8px 0 0; padding-left: 18px; line-height: 1.7; }
    .phone-frame { max-width: 680px; margin: 0 auto; background: #FFFFFF; padding: 28px 24px; border-radius: 12px; box-shadow: 0 4px 20px rgba(15,23,42,0.08); }
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <div class="toolbar-title">EVSir 公众号排版预览${opts.columnLabel ? ` · ${escapeHtml(opts.columnLabel)}` : ""}</div>
      <div class="toolbar-sub">推荐标题：${escapeHtml(finalTitle)}</div>
    </div>
    <button class="btn" id="copyBtn" onclick="copyForWechat()">一键复制到公众号后台</button>
  </div>
  ${candidatesHtml}
  <div class="phone-frame">
    ${sectionHtml}
  </div>
  <script>
    function copyForWechat() {
      const el = document.getElementById('wechat-article-body');
      // 保留通栏百分比，避免浏览器把窄预览的计算宽度写进剪贴板。
      function copyArticle(event) {
        if (!event.clipboardData) return;
        event.clipboardData.setData("text/html", el.outerHTML);
        event.clipboardData.setData("text/plain", el.innerText);
        event.preventDefault();
      }
      document.addEventListener("copy", copyArticle, {once:true});
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      try {
        if (!document.execCommand('copy')) throw Error('copy failed');
        const btn = document.getElementById('copyBtn');
        btn.textContent = '已复制！直接去公众号后台粘贴';
        btn.style.background = '#16A34A';
        setTimeout(() => { btn.textContent = '一键复制到公众号后台'; btn.style.background = '#2563EB'; }, 3000);
      } catch (e) {
        alert('复制失败，请手动全选正文区域复制。');
      } finally {
        document.removeEventListener("copy", copyArticle);
      }
      sel.removeAllRanges();
    }
  </script>
</body>
</html>`;
}

/** 抓取配图转 base64 data URI（粘贴进微信编辑器可直接显示）；失败记 null 出占位 */
export async function fetchImagesAsDataUris(urls: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  await Promise.all(
    urls.map(async (url) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15_000);
        const res = await fetch(url, { signal: controller.signal, headers: { "User-Agent": "EVSir-WeChat-Pipeline/1.0" } });
        clearTimeout(timer);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (!/^image\/(png|jpe?g|webp|gif|avif)\b/i.test(res.headers.get("content-type") || "")) throw Error("无效图片");
        const buf = Buffer.from(await res.arrayBuffer());
        if (!buf.length || buf.length > 4 * 1024 * 1024) throw new Error("图片为空或过大");
        const type = res.headers.get("content-type")?.split(";")[0] || "image/jpeg";
        out[url] = `data:${type};base64,${buf.toString("base64")}`;
      } catch {
        out[url] = null;
      }
    }),
  );
  return out;
}

export async function buildWechatArticleFragmentAsync(opts: WechatRenderOptions) {
  const imageDataUris = opts.imageDataUris ?? (await fetchImagesAsDataUris(extractMarkdownImageUrls(opts.markdown)));
  return buildWechatArticleFragment({ ...opts, imageDataUris });
}

export async function buildWechatPreviewHtmlAsync(opts: WechatRenderOptions): Promise<string> {
  const imageDataUris = opts.imageDataUris ?? (await fetchImagesAsDataUris(extractMarkdownImageUrls(opts.markdown)));
  return buildWechatPreviewHtml({ ...opts, imageDataUris });
}
