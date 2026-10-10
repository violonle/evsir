// Vertical share posters for hot stories and daily reports. Poster text is converted to paths by
// Satori with bundled fonts, while the user-provided blue city image stays as the photo background.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import satori from "satori";
import sharp from "sharp";
import { renderSVG } from "uqr";
import type { HotEntryView, ReportDetail, StoryDetail } from "@evsir/contracts/site";
import { SITE } from "@evsir/industry/site";
import { config, REPO_ROOT } from "@evsir/backend/config";
import { produceImage } from "@evsir/backend/media/images";
import { h, posterFonts, SITE_HOST, type Node } from "./render.ts";

const VERSION = "content-poster-2026-10-04.3";
const WIDTH = 1080;
const STORY_HEIGHT = 1680;
const DAILY_HEIGHT = 1440;
const PAD = 68;
const CONTENT_WIDTH = WIDTH - PAD * 2;
const PAPER = "#f8fbfc";
const ACCENT = "#57c8cf";
const INK = "#0f252b";
const CACHE_DIR = path.join(config.dataDir, "ogcache");
const STORY_BACKGROUND_FILE = path.join(REPO_ROOT, "assets/evsir-hot-poster-background-720.jpg");
const DAILY_BACKGROUND_FILE = path.join(REPO_ROOT, "assets/evsir-hot-daily-poster-background-720.jpg");
const PNG_OPTIONS = { compressionLevel: 9, adaptiveFiltering: true } as const;

export interface HotPosterContent {
  url: string;
  story: StoryDetail;
  ranking: HotEntryView | null;
}

export interface DailyPosterContent {
  url: string;
  report: ReportDetail;
  issue: number;
}

type ContentPoster =
  | { kind: "story"; content: HotPosterContent }
  | { kind: "daily"; content: DailyPosterContent };

let storyBackgroundPromise: Promise<Buffer> | null = null;
let dailyBackgroundPromise: Promise<Buffer> | null = null;
function background(kind: "story" | "daily") {
  if (kind === "story") storyBackgroundPromise ??= readFile(STORY_BACKGROUND_FILE);
  else dailyBackgroundPromise ??= readFile(DAILY_BACKGROUND_FILE);
  return kind === "story" ? storyBackgroundPromise! : dailyBackgroundPromise!;
}

function clamp(text: string | null | undefined, max: number) {
  const chars = [...(text ?? "").replace(/\s+/g, " ").trim()];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : chars.join("");
}

function svgData(svg: string) {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function sparkline(values: Array<number | null>) {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value));
  const width = 900;
  const height = 190;
  const pad = 14;
  if (valid.length < 2) {
    return svgData(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><path d="M${pad} ${height - pad}H${width - pad}" fill="none" stroke="#176b75" stroke-width="8" stroke-linecap="round"/></svg>`);
  }
  const max = Math.max(...valid) || 1;
  const step = (width - pad * 2) / Math.max(1, values.length - 1);
  const y = (value: number) => pad + (1 - value / max) * (height - pad * 2);
  const runs: string[] = [];
  let run: string[] = [];
  values.forEach((value, i) => {
    if (value === null || !Number.isFinite(value)) {
      if (run.length) runs.push(run.join(" "));
      run = [];
    } else {
      run.push(`${(pad + i * step).toFixed(1)},${y(value).toFixed(1)}`);
    }
  });
  if (run.length) runs.push(run.join(" "));
  const line = runs.map((points) => `<polyline points="${points}" fill="none" stroke="#176b75" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
  const area = runs.map((points) => {
    const first = points.split(" ")[0]!.split(",")[0]!;
    const last = points.split(" ").at(-1)!.split(",")[0]!;
    return `<polygon points="${first},${height - pad} ${points} ${last},${height - pad}" fill="#176b75" fill-opacity="0.13"/>`;
  }).join("");
  const last = [...values].map((value, i) => ({ value, i })).filter((v): v is { value: number; i: number } => v.value !== null && Number.isFinite(v.value)).at(-1)!;
  return svgData(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${area}${line}<circle cx="${pad + last.i * step}" cy="${y(last.value)}" r="12" fill="#fff" stroke="#176b75" stroke-width="8"/></svg>`);
}

function qr(url: string) {
  return svgData(renderSVG(url, { border: 0, ecc: "M", blackColor: INK, whiteColor: "#ffffff" }));
}

function darkOverlay(height: number) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}"><rect width="100%" height="100%" fill="#051319" fill-opacity="0.58"/></svg>`);
}

function badgeLabel(badge: HotEntryView["badges"][number]) {
  return badge === "rising" ? "发酵中" : badge === "surge" ? "热度上升" : "新上榜";
}

interface PosterSourceFace {
  name: string;
  image: string | null;
}

async function posterSourceFaces({ story, ranking }: HotPosterContent): Promise<PosterSourceFace[]> {
  const seen = new Set<string>();
  const participants = ranking?.participants.filter((p) => p.kind === "editorial") ?? [];
  const sources = participants.length
    ? participants.map((p) => ({ name: p.name, iconUrl: p.iconUrl }))
    : story.timeline.map((item) => item.source);
  const faces: PosterSourceFace[] = [];

  for (const source of sources) {
    if (seen.has(source.name)) continue;
    seen.add(source.name);
    let image: string | null = null;
    if (source.iconUrl) {
      try {
        const icon = new URL(source.iconUrl, config.siteUrl);
        if (icon.pathname === "/api/img-proxy") {
          const original = icon.searchParams.get("u");
          if (original) {
            const rendered = await produceImage(original, "avatar");
            image = `data:image/png;base64,${(await sharp(rendered.body).png().toBuffer()).toString("base64")}`;
          }
        } else if (/^\/source-icons\/(?:x\.svg|evsir-source-\d+\.webp)$/.test(icon.pathname)) {
          const filename = path.basename(icon.pathname);
          const local = await readFile(path.join(REPO_ROOT, "apps/web/public/source-icons", filename));
          image = `data:image/png;base64,${(await sharp(local).png().toBuffer()).toString("base64")}`;
        }
      } catch {
        // The avatar face below remains available when a source icon cannot be read.
      }
    } else if (source.name.trim().startsWith("@")) {
      try {
        image = svgData(await readFile(path.join(REPO_ROOT, "apps/web/public/source-icons/x.svg"), "utf8"));
      } catch {
        // Use the source initial if the local X mark is unavailable.
      }
    }
    faces.push({ name: source.name, image });
    if (faces.length === 3) break;
  }
  return faces;
}

function storyTree({ url, story, ranking }: HotPosterContent, sourceFaces: PosterSourceFace[]): Node {
  const spark = ranking?.spark ?? story.heat.slice(-24).map((point) => point.heat);
  const observed = spark.filter((value): value is number => value !== null);
  const peak = observed.length ? Math.max(...observed) : Math.round(ranking?.heat ?? story.whyHot.heat ?? 0);
  const peakIndex = spark.findIndex((value) => value === peak);
  const latestPeak = peakIndex < 0 ? "观测中" : peakIndex >= spark.length - 1 ? "当前" : `${spark.length - 1 - peakIndex} 小时前`;
  const badge = ranking?.badges[0] ? badgeLabel(ranking.badges[0]) : story.status === "settled" ? "历史事件" : "持续更新";
  const change = ranking?.trend === "up" && ranking.trendPct !== null
    ? `↑ ${Math.round(Math.abs(ranking.trendPct))}%`
    : ranking?.trend === "down" && ranking.trendPct !== null
      ? `↓ ${Math.round(Math.abs(ranking.trendPct))}%`
      : ranking?.trend === "flat" ? "持平" : "热度走势";
  const summary = clamp(story.digest ?? story.summary ?? story.excerpt?.text, 126);
  const latest = clamp(ranking?.latest ?? story.latest, 80);
  const sourceNames = ranking?.sourceNames ?? [...new Set(story.timeline.map((item) => item.source.name))];
  const sourceLine = sourceNames.length ? `${sourceNames.join("、")}${(ranking?.sourceCount ?? story.sourceCount) > sourceNames.length ? ` 等 ${ranking?.sourceCount ?? story.sourceCount} 个来源` : ""}` : `${story.sourceCount} 个报道来源`;
  const title = clamp(story.title, 60);
  const rank = ranking?.rank ?? story.whyHot.rank;
  const heat = Math.round(ranking?.heat ?? story.whyHot.heat ?? 0);
  const qrImage = qr(url);

  return h("div", { width: WIDTH, height: STORY_HEIGHT, display: "flex", flexDirection: "column", padding: `${PAD}px`, fontFamily: "Noto Sans SC", color: PAPER }, [
    h("div", { display: "flex", alignItems: "center", justifyContent: "space-between" }, [
      h("div", { display: "flex", alignItems: "center", gap: 16 }, [
        h("div", { display: "flex", fontFamily: "Noto Serif SC", fontSize: 48, fontWeight: 700, letterSpacing: -2, color: PAPER }, "EVSir"),
        h("div", { display: "flex", fontSize: 20, color: ACCENT }, "·"),
        h("div", { display: "flex", fontSize: 28, fontWeight: 700, letterSpacing: 2, color: ACCENT }, "热点追踪"),
      ]),
      h("div", { display: "flex", fontSize: 23, color: "rgba(248,251,252,0.82)" }, SITE_HOST),
    ]),
    h("div", { display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 40 }, [
      h("div", { display: "flex", alignItems: "center", gap: 16 }, [
        h("div", { display: "flex", fontFamily: "Noto Serif SC", fontSize: 34, fontWeight: 700, letterSpacing: 4, color: PAPER }, rank === null ? "热点" : `NO.${String(rank).padStart(2, "0")}`),
        h("div", { display: "flex", padding: "8px 18px", backgroundColor: "rgba(255,255,255,0.88)", color: "#7e5a24", fontSize: 23, fontWeight: 600 }, badge),
      ]),
      h("div", { display: "flex", padding: "8px 18px", backgroundColor: "rgba(250,245,243,0.9)", color: change.startsWith("↓") ? "#66757a" : "#bd5039", fontSize: 24, fontWeight: 600 }, change),
    ]),
    h("div", { display: "flex", flexDirection: "column", marginTop: 22, padding: "22px 30px", backgroundColor: "rgba(246,250,250,0.94)", color: "#4c5e64", border: "1px solid rgba(255,255,255,0.65)" }, [
      h("div", { display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 22 }, [
        h("div", { display: "flex", fontWeight: 700 }, "24 小时热度"),
        h("div", { display: "flex" }, [`峰值 `, h("span", { display: "flex", color: INK }, String(Math.round(peak))), ` · ${latestPeak}`]),
      ]),
      h("img", { display: "block", width: CONTENT_WIDTH - 60, height: 136, marginTop: 8 }, undefined, { src: sparkline(spark), width: CONTENT_WIDTH - 60, height: 136 }),
      h("div", { display: "flex", justifyContent: "space-between", marginTop: 4, fontSize: 19 }, [h("div", { display: "flex" }, "24 小时前"), h("div", { display: "flex" }, "现在")]),
    ]),
    h("div", { display: "flex", flexDirection: "column", marginTop: 26 }, [
      h("div", { display: "flex", fontFamily: "Noto Serif SC", fontSize: 56, fontWeight: 700, lineHeight: 1.22, color: ACCENT }, title),
      summary ? h("div", { display: "flex", marginTop: 16, fontSize: 28, lineHeight: 1.52, color: PAPER }, summary) : null,
    ].filter(Boolean)),
    latest ? h("div", { display: "flex", marginTop: 20, padding: "20px 24px", backgroundColor: "rgba(5,27,33,0.82)", borderLeft: `8px solid ${ACCENT}`, fontSize: 25, lineHeight: 1.55, color: PAPER }, [
      h("div", { display: "flex", marginRight: 18, color: ACCENT, fontSize: 26, fontWeight: 700 }, "最新进展"),
      h("div", { display: "flex", flex: 1 }, latest),
    ]) : null,
    h("div", { display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 20, padding: "15px 18px", gap: 16, backgroundColor: "rgba(246,250,250,0.94)", color: INK }, [
      h("div", { display: "flex", alignItems: "center", minWidth: 0, flex: 1, gap: 14 }, [
        h("div", { display: "flex", flexShrink: 0, gap: 0 }, sourceFaces.map(({ name, image }, index) => image
          ? h("img", { display: "flex", width: 38, height: 38, marginLeft: index ? -10 : 0, zIndex: index + 1, boxSizing: "border-box", border: "2px solid #f6fafa", borderRadius: 999, objectFit: "cover", backgroundColor: "#ffffff" }, undefined, { src: image, width: 38, height: 38 })
          : h("div", { display: "flex", width: 38, height: 38, marginLeft: index ? -10 : 0, zIndex: index + 1, boxSizing: "border-box", alignItems: "center", justifyContent: "center", border: "2px solid #f6fafa", borderRadius: 999, backgroundColor: ["#829061", "#418c88", "#9c8754"][index]!, color: "#fff", fontSize: 18, fontWeight: 700 }, [...name][0] ?? "源"))),
        h("div", { display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }, [
          h("div", { display: "flex", fontSize: 18, lineHeight: 1.35, color: "#33474d" }, clamp(sourceLine, 48)),
          h("div", { display: "flex", marginTop: 4, fontSize: 16, color: "#66757a" }, `${ranking?.participantCount ?? story.whyHot.participants48h} 位参与者`),
        ]),
      ]),
      h("div", { display: "flex", alignItems: "center", flexShrink: 0, gap: 10, padding: "8px 14px", backgroundColor: "#dff2f0", color: "#176b75" }, [
        h("div", { display: "flex", fontSize: 64, fontWeight: 700, lineHeight: 0.95 }, String(heat)),
        h("div", { display: "flex", flexDirection: "column", fontSize: 17, fontWeight: 700, lineHeight: 1.25 }, "热度指数"),
      ]),
    ]),
    h("div", { display: "flex", flex: 1 }),
    h("div", { display: "flex", alignItems: "center", padding: "22px 26px", backgroundColor: "#ffffff", color: INK }, [
      h("img", { width: 160, height: 160 }, undefined, { src: qrImage, width: 160, height: 160 }),
      h("div", { display: "flex", flexDirection: "column", marginLeft: 26, flex: 1 }, [
        h("div", { display: "flex", fontSize: 28, fontWeight: 700 }, "扫码查看事件详情"),
        h("div", { display: "flex", marginTop: 8, fontSize: 21, color: "#66757a" }, "热度走势 · 最新进展 · 完整报道"),
        h("div", { display: "flex", marginTop: 14, fontSize: 20, color: "#176b75" }, SITE_HOST),
      ]),
    ]),
  ].filter(Boolean));
}

function weekday(key: string) {
  return new Intl.DateTimeFormat("zh-CN", { weekday: "long", timeZone: "Asia/Shanghai" }).format(new Date(`${key}T12:00:00+08:00`));
}

function dailyTree({ url, report, issue }: DailyPosterContent): Node {
  const date = `${report.key.slice(0, 4)}年${Number(report.key.slice(5, 7))}月${Number(report.key.slice(8, 10))}日`;
  const month = `${report.key.slice(0, 4)} 年 ${Number(report.key.slice(5, 7))} 月`;
  const day = String(Number(report.key.slice(8, 10))).padStart(2, "0");
  const coverSummary = clamp(report.lead?.leadParagraph ?? report.overview, 145);
  const leadTitle = clamp(report.lead?.title ?? report.highlights[0]?.title ?? report.title, 58);
  const highlights = report.highlights.slice(0, 3);
  const qrImage = qr(url);
  const metricLabels: Array<[string, string]> = [
    ["totalEvents", "件大事"], ["totalStories", "件大事"], ["sourcesCount", "个来源"],
    ["firstPartyEvents", "件一手发布"], ["vehicleNews", "条车型动态"], ["selectedCount", "条精选"], ["reportsCovered", "期日报"],
  ];
  const metrics = metricLabels.filter(([key]) => typeof report.metrics[key] === "number" && (key !== "vehicleNews" || report.metrics[key]! > 0)).slice(0, 3);
  return h("div", { width: WIDTH, height: DAILY_HEIGHT, display: "flex", flexDirection: "column", padding: `${PAD}px`, fontFamily: "Noto Sans SC", color: PAPER }, [
    h("div", { display: "flex", justifyContent: "space-between", fontSize: 24, color: "rgba(248,251,252,0.8)" }, [
      h("div", { display: "flex" }, `${date} · ${weekday(report.key)}`),
      h("div", { display: "flex" }, "每天 08:00 出刊"),
    ]),
    h("div", { display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 40 }, [
      h("div", { display: "flex", flexDirection: "column", flex: 1 }, [
        h("div", { display: "flex", marginBottom: 8, fontFamily: "Noto Serif SC", fontSize: 48, fontWeight: 700, letterSpacing: -2, color: PAPER }, "EVSir"),
        h("div", { display: "flex", alignItems: "baseline", fontSize: 82, fontWeight: 700, lineHeight: 1.15, letterSpacing: 1 }, [
          h("div", { display: "flex", color: ACCENT }, "汽车"),
          h("div", { display: "flex", color: PAPER }, "日报"),
        ]),
        h("div", { display: "flex", marginTop: 12, fontSize: 20, letterSpacing: 7, color: "rgba(248,251,252,0.72)" }, "电仕 EVSir"),
      ]),
      h("div", { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 202, height: 238, padding: 18, border: "1px solid rgba(255,255,255,0.62)", backgroundColor: "rgba(248,251,252,0.9)", color: "#475b61" }, [
        h("div", { display: "flex", fontSize: 20, letterSpacing: 4 }, `第 ${issue} 期`),
        h("div", { display: "flex", marginTop: 10, fontFamily: "Noto Serif SC", fontSize: 82, fontWeight: 700, lineHeight: 1, color: INK }, day),
        h("div", { display: "flex", flexDirection: "column", alignItems: "center", marginTop: 14, fontSize: 19, lineHeight: 1.4 }, [
          h("div", { display: "flex" }, month),
          h("div", { display: "flex" }, weekday(report.key)),
        ]),
      ]),
    ]),
    h("div", { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 26, marginTop: 22, padding: "16px 0", borderTop: "2px solid rgba(255,255,255,0.58)", borderBottom: "2px solid rgba(255,255,255,0.58)" }, [
      ...metrics.map(([key, label]) => h("div", { display: "flex", alignItems: "baseline", gap: 8 }, [
        h("div", { display: "flex", fontSize: 29, fontWeight: 700, lineHeight: 1, color: PAPER }, String(report.metrics[key])),
        h("div", { display: "flex", fontSize: 19, color: "rgba(248,251,252,0.7)" }, label),
      ])),
      h("div", { display: "flex", marginLeft: "auto", fontSize: 19, color: "rgba(248,251,252,0.72)" }, `约 ${report.readingMinutes} 分钟`),
    ]),
    h("div", { display: "flex", flexDirection: "column", marginTop: 30 }, [
      h("div", { display: "flex", fontFamily: "Noto Serif SC", fontSize: 51, fontWeight: 700, lineHeight: 1.25, color: PAPER }, leadTitle),
      coverSummary ? h("div", { display: "flex", marginTop: 18, fontSize: 27, lineHeight: 1.6, color: "rgba(248,251,252,0.88)" }, coverSummary) : null,
    ].filter(Boolean)),
    highlights.length ? h("div", { display: "flex", flexDirection: "column", marginTop: 24, padding: "18px 22px", backgroundColor: "rgba(7,26,32,0.55)" }, [
      h("div", { display: "flex", marginBottom: 10, fontSize: 20, fontWeight: 700, color: ACCENT }, "今日看点"),
      ...highlights.map((item, index) => h("div", { display: "flex", alignItems: "flex-start", marginTop: index ? 10 : 0, fontSize: 22, lineHeight: 1.45, color: PAPER }, [
        h("div", { display: "flex", width: 34, flexShrink: 0, color: ACCENT, fontWeight: 700 }, `${index + 1}.`),
        h("div", { display: "flex", flex: 1 }, clamp(item.title, 42)),
      ])),
    ]) : null,
    h("div", { display: "flex", flex: 1 }),
    h("div", { display: "flex", alignItems: "center", padding: "24px 30px", backgroundColor: "#ffffff", color: INK }, [
      h("img", { width: 174, height: 174 }, undefined, { src: qrImage, width: 174, height: 174 }),
      h("div", { display: "flex", flexDirection: "column", marginLeft: 30, flex: 1 }, [
        h("div", { display: "flex", fontSize: 31, fontWeight: 700 }, "扫码阅读本期日报"),
        h("div", { display: "flex", marginTop: 10, fontSize: 23, color: "#66757a" }, "今日看点 · 完整版面 · 原文链接"),
        h("div", { display: "flex", marginTop: 18, fontSize: 22, color: "#176b75" }, SITE_HOST),
      ]),
    ]),
  ]);
}

const inflight = new Map<string, Promise<{ png: Buffer; etag: string }>>();

function render(content: ContentPoster): Promise<{ png: Buffer; etag: string }> {
  const etag = createHash("sha256").update(VERSION).update(JSON.stringify(content)).digest("hex").slice(0, 24);
  let pending = inflight.get(etag);
  if (!pending) {
    pending = (async () => {
      const file = path.join(CACHE_DIR, `content-poster-${etag}.png`);
      try { return { png: await readFile(file), etag }; } catch { /* render below */ }
      const tree = content.kind === "story"
        ? storyTree(content.content, await posterSourceFaces(content.content))
        : dailyTree(content.content);
      const height = content.kind === "story" ? STORY_HEIGHT : DAILY_HEIGHT;
      const svg = await satori(tree as never, { width: WIDTH, height, fonts: await posterFonts() });
      const png = await sharp(await background(content.kind))
        .resize(WIDTH, height, { fit: "cover", position: "centre" })
        .composite([{ input: darkOverlay(height) }, { input: Buffer.from(svg) }])
        .png(PNG_OPTIONS)
        .toBuffer();
      await mkdir(CACHE_DIR, { recursive: true });
      const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
      await writeFile(tmp, png);
      await rename(tmp, file);
      return { png, etag };
    })().finally(() => inflight.delete(etag));
    inflight.set(etag, pending);
  }
  return pending;
}

export function renderHotPoster(content: HotPosterContent) {
  return render({ kind: "story", content });
}

export function renderDailyPoster(content: DailyPosterContent) {
  return render({ kind: "daily", content });
}
