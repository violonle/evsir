// 品牌图卡生成器：趋势动量柱图 + 关键数字 + 图谱关键关系，自包含 HTML。
// 设计沿用 2026-12-12 已确认样张（mockups/brand-card.html）：黄黑体系、
// logo lockup 原样嵌入 base64（assets/evsir-yellow.png 用户提供，不改色不改字）、
// 底部 evsir.vip 标识。PNG 渲染：VM 无浏览器时输出 HTML，Mac 上浏览器打开截图即可，
// 或后续接渲染管线；不为此引入重型依赖。

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { EvsirClient } from "./evsir-client.ts";
import { buildEvidencePackV2 } from "./pack.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadLogoDataUri(): string {
  const candidates = [
    path.resolve(__dirname, "..", "assets", "evsir-yellow.png"),
    path.resolve(__dirname, "..", "..", "user", "media_library", "image", "logo-2.png"),
  ];
  for (const p of candidates) {
    if (existsSync(p)) {
      return `data:image/png;base64,${readFileSync(p).toString("base64")}`;
    }
  }
  return "";
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export interface BrandCardResult {
  html: string;
  topic: string;
  trendName: string | null;
  numbersUsed: string[];
  relationsUsed: string[];
}

export async function buildBrandCard(
  client: EvsirClient,
  opts: { topic: string; baseUrl: string },
): Promise<BrandCardResult> {
  const topic = opts.topic.trim();
  const pack = await buildEvidencePackV2(client, { topic, baseUrl: opts.baseUrl });
  const trend = pack.trends[0] ?? null;
  const today = new Date().toISOString().slice(0, 10);

  // 趋势柱图（无匹配趋势时整段省略，不编造）
  let chartHtml = "";
  let trendLine = "";
  if (trend) {
    const counts = trend.dailyCounts.map((d) => d.count);
    const maxC = Math.max(...counts, 1);
    const prev7 = counts.slice(0, 7).reduce((a, b) => a + b, 0);
    const last7 = counts.slice(7).reduce((a, b) => a + b, 0);
    const peakIdx = counts.indexOf(maxC);
    const peakDate = trend.dailyCounts[peakIdx]?.date.slice(5).replace("-", "/") ?? "";
    trendLine = `近 7 日 ${last7} 条 vs 前 7 日 ${prev7} 条，方向 ${trend.direction}；${peakDate} 单日峰值 ${maxC} 条`;
    const bars = trend.dailyCounts
      .map((d) => {
        const h = Math.max(Math.round((d.count / maxC) * 110), 3);
        const color = d.count === maxC && maxC > 0 ? "#F5D90A" : "#1a1a1a";
        const label =
          d.count > 0
            ? `<div style="font-size:11px;font-weight:700;color:#1a1a1a">${d.count}</div>`
            : `<div style="font-size:11px;color:#bbb">0</div>`;
        const md = d.date.slice(5).replace("-", "/");
        return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:150px">${label}<div style="width:70%;height:${h}px;background:${color};border-radius:3px 3px 0 0"></div><div style="font-size:10px;color:#888;margin-top:4px;transform:rotate(-38deg);white-space:nowrap">${md}</div></div>`;
      })
      .join("");
    chartHtml = `<div style="display:flex;gap:2px;padding:10px 18px 26px;border-bottom:1px solid #eee">${bars}</div>`;
  }

  // 关键数字：取证据包数据表前 4 个不同数值，语境截短作注脚
  const seenVal = new Set<string>();
  const UNIT_PRIORITY = ["亿次", "座", "%", "万辆", "亿", "万", "台", "辆", "公里"];
  const numbers = pack.keyNumbers
    .filter((n) => !/^20\d\d年$/.test(n.value)) // 年份不是关键数字
    .map((n, i) => ({ n, i, pri: UNIT_PRIORITY.findIndex((u) => n.value.endsWith(u)) }))
    .sort((a, b) => (a.pri === -1 ? 99 : a.pri) - (b.pri === -1 ? 99 : b.pri) || a.i - b.i)
    .map((x) => x.n)
    .filter((n) => {
      if (seenVal.has(n.value)) return false;
      seenVal.add(n.value);
      return true;
    })
    .slice(0, 4);
  const numbersHtml = numbers.length
    ? `<div style="display:grid;grid-template-columns:repeat(${numbers.length},1fr);text-align:center;padding:16px 10px;border-bottom:1px solid #eee">${numbers
        .map((n) => {
          const m = n.value.match(/^([\d,]+\.?\d*)(.*)$/);
          const big = m ? m[1] : n.value;
          const unit = m ? m[2] : "";
          return `<div><div style="font-size:24px;font-weight:800">${esc(big)}<span style="font-size:13px">${esc(unit)}</span></div><div style="font-size:11px;color:#777;margin-top:2px">${esc(n.context.slice(0, 18))} [${n.evidenceId}]</div></div>`;
        })
        .join("")}</div>`
    : "";

  // 图谱关键关系前 3 条
  const relations = pack.graph.edges.slice(0, 3);
  const relationsHtml = relations.length
    ? `<div style="padding:14px 20px">
    <div style="font-size:12px;font-weight:700;letter-spacing:1px;color:#888;margin-bottom:8px">新闻图谱 · 同篇提及</div>
    <div style="font-size:14px;line-height:1.9">${relations
      .map((e) => `<b>${esc(e.source)}</b> — ${esc(e.target)}（证据 ${e.evidenceCount}，最新 ${e.latestAt}）`)
      .join("<br>")}</div>
  </div>`
    : "";

  const logo = loadLogoDataUri();
  const bg = "data:image/png;base64," + readFileSync(path.join(__dirname,"../assets/research-bg.png")).toString("base64");
  const title = trend ? `${trend.name} · 14 日报道动量` : `${topic} · 信号卡`;
  const subtitle = trendLine || `近 ${pack.days} 天证据 ${pack.evidence.length} 条（同事件合并后），原始报道 ${pack.stats.rawItems} 条`;

  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>EVSir 信号卡 · ${esc(topic)}</title></head>
<body style="margin:0;padding:24px;background:#f5f5f5">
<div style="box-sizing:border-box;max-width:580px;margin:0 auto;font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;border:2px solid #1a1a1a;border-radius:14px;overflow:hidden;background:#fff;color:#1a1a1a">
  <div style="background:#102243 url(${bg}) center 69% / cover;color:white;padding:24px 18px;display:flex;align-items:center;justify-content:space-between">
    ${logo ? `<div style="width:176px;height:50px;overflow:hidden;position:relative"><img src="${logo}" style="position:absolute;width:204px;max-width:none;left:-15px;top:-22px" alt="EVSir"></div>` : `<div style="font-weight:800">EVSir</div>`}
    <div style="text-align:right">
      <div style="font-size:15px;font-weight:800;letter-spacing:2px">信号卡</div>
      <div style="font-size:11px;color:#eef3ff">${today} 监测</div>
    </div>
  </div>
  <div style="padding:18px 20px 6px">
    <div style="font-size:22px;font-weight:800">${esc(title)}</div>
    <div style="font-size:13px;color:#555;margin-top:4px">${esc(subtitle)}</div>
    <p style="line-height:1.8;font-size:15px">${esc(pack.evidence[0]?.summary || pack.evidence[0]?.title || "")}</p>
  </div>
  ${chartHtml}
  ${numbersHtml}
  ${relationsHtml}
  <div style="background:#1a1a1a;color:#F5D90A;padding:10px 20px;font-size:12px;display:flex;justify-content:space-between">
    <span>数据来源：EVSir 情报平台</span><span style="font-weight:800">evsir.vip</span>
  </div>
</div>
</body></html>`;

  return {
    html,
    topic,
    trendName: trend?.name ?? null,
    numbersUsed: numbers.map((n) => n.value),
    relationsUsed: relations.map((e) => `${e.source} — ${e.target}`),
  };
}
