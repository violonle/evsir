// Share posters (1080×1440 PNG) for articles. The title and wordmark use the site's serif family;
// utility text uses the bundled Noto Sans SC font. The QR code opens the article on the site.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import satori from "satori";
import sharp from "sharp";
import { renderSVG } from "uqr";
import { SITE } from "@evsir/industry/site";
import { config, REPO_ROOT } from "@evsir/backend/config";
import { h, posterFonts, SITE_HOST, type Node } from "./render.ts";

export const POSTER_TEMPLATE_VERSION = "poster-2026-10-03.4";
const WIDTH = 1080;
const HEIGHT = 1440;
const CACHE_DIR = path.join(config.dataDir, "ogcache");
const BACKGROUND_FILE = path.join(REPO_ROOT, "assets/evsir-poster-background-720.jpg");
const BLACK_OVERLAY = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><rect width="100%" height="100%" fill="#000000" fill-opacity="0.5"/></svg>`);
const POSTER_PNG = { compressionLevel: 9, adaptiveFiltering: true } as const;

export interface Poster {
  url: string;
  kicker: string;
  title: string;
  summary: string | null;
  source: string;
  date: string;
  score: number | null;
}


function clamp(text: string, max: number) {
  const chars = [...text.replace(/\s+/g, " ").trim()];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : chars.join("");
}

const INK = "#0e191b";
const PAPER = "#ffffff";
const ACCENT = "#176b75";
const CONTENT_WIDTH = WIDTH - 176;

let backgroundPromise: Promise<Buffer> | null = null;

function background() {
  backgroundPromise ??= readFile(BACKGROUND_FILE);
  return backgroundPromise;
}

function titleLines(text: string, fontSize: number) {
  const maxUnits = (CONTENT_WIDTH / fontSize) * 0.88;
  const lines: string[] = [];
  let line = "";
  let width = 0;
  for (const char of text) {
    const isWide = /[\u2e80-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/u.test(char);
    const units = isWide ? 1 : /\s/u.test(char) ? 0.32 : /[ilI.,:;'!|]/u.test(char) ? 0.3 : /[MW@%&]/u.test(char) ? 0.82 : 0.56;
    if (line && width + units > maxUnits) {
      lines.push(line);
      line = "";
      width = 0;
    }
    line += char;
    width += units;
  }
  if (line) lines.push(line);
  return lines;
}

async function tree(p: Poster): Promise<Node> {
  const title = clamp(p.title, 72);
  const len = [...title].length;
  const titleSize = len > 48 ? 58 : len > 30 ? 66 : 76;
  const lines = titleLines(title, titleSize);
  const titleLineHeight = Math.ceil(titleSize * 1.3);
  const headline = h(
    "div",
    { display: "flex", flexDirection: "column", width: CONTENT_WIDTH, height: titleLineHeight * lines.length, marginTop: 30, fontFamily: "Noto Serif SC", fontSize: titleSize, fontWeight: 700, lineHeight: `${titleLineHeight}px`, color: PAPER },
    lines.map((line) => h("div", { display: "flex", width: CONTENT_WIDTH, height: titleLineHeight }, line)),
  );
  // The summary takes the room the title leaves.
  const summary = p.summary ? clamp(p.summary, len > 48 ? 120 : len > 30 ? 150 : 180) : null;
  const qr = `data:image/svg+xml;base64,${Buffer.from(renderSVG(p.url, { border: 0, ecc: "M", blackColor: INK, whiteColor: "#ffffff" })).toString("base64")}`;
  return h(
    "div",
    {
      width: WIDTH,
      height: HEIGHT,
      display: "flex",
      flexDirection: "column",
      padding: "84px 88px 66px",
      fontFamily: "Noto Sans SC",
      color: INK,
    },
    [
      h("div", { display: "flex", alignItems: "flex-start", justifyContent: "space-between" }, [
        h("div", { display: "flex", flexDirection: "column" }, [
          h("div", { display: "flex", alignItems: "center", width: 250, height: 78, fontFamily: "Noto Serif SC", fontSize: 68, fontWeight: 700, letterSpacing: -2.7, lineHeight: "78px", color: PAPER }, "EVSir"),
        h("div", { display: "flex", marginTop: 2, fontSize: 22, lineHeight: 1.35, color: "#f0f4f3" }, "从热点中发掘汽车未来的信号"),
      ]),
        h("div", { display: "flex", fontSize: 26, color: "#f0f4f3" }, p.date),
      ]),
      h("div", { display: "flex", alignItems: "center", marginTop: 54 }, [
        h("div", { width: 12, height: 12, borderRadius: 999, backgroundColor: "#a6d4c3", marginRight: 16 }),
        h("div", { display: "flex", fontSize: 30, fontWeight: 700, color: "#e0f0e9", letterSpacing: 1 }, clamp(p.kicker, 20)),
        p.score !== null
          ? h("div", { display: "flex", marginLeft: 20, padding: "4px 16px", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.84)", fontSize: 26, color: "#0f5a63" }, `精选 · ${Math.round(p.score)} 分`)
          : null,
      ].filter(Boolean)),
      headline,
      summary ? h("div", { display: "flex", marginTop: 36, fontSize: 36, lineHeight: 1.7, color: PAPER }, summary) : null,
      h("div", { display: "flex", marginTop: 36, fontSize: 28, color: PAPER }, clamp(`来源：${p.source}`, 34)),
      h("div", { display: "flex", flex: 1 }),
      h(
        "div",
        { display: "flex", alignItems: "center", padding: "36px 40px", borderRadius: 0, backgroundColor: "#ffffff", boxShadow: "0 1px 2px rgba(14,25,27,0.06), 0 12px 32px rgba(14,25,27,0.07)" },
        [
          h("img", { width: 200, height: 200 }, undefined, { src: qr, width: 200, height: 200 }),
          h("div", { display: "flex", flexDirection: "column", marginLeft: 44, flex: 1 }, [
            h("div", { display: "flex", fontSize: 36, fontWeight: 700, color: INK }, "长按识别二维码"),
            h("div", { display: "flex", marginTop: 14, fontSize: 28, lineHeight: 1.5, color: "#66757a" }, "阅读全文、中文译文与原文链接"),
            h("div", { display: "flex", marginTop: 22, fontSize: 26, color: ACCENT }, SITE_HOST),
          ]),
        ],
      ),
    ].filter(Boolean),
  );
}

export function posterEtag(p: Poster): string {
  return createHash("sha256").update(POSTER_TEMPLATE_VERSION).update(SITE.name).update(SITE_HOST).update(JSON.stringify(p)).digest("hex").slice(0, 24);
}

/** PNG bytes for a poster, from the disk cache when this exact poster was rendered before. */
const inflight = new Map<string, Promise<{ png: Buffer; etag: string }>>();

export function renderPoster(p: Poster): Promise<{ png: Buffer; etag: string }> {
  const etag = posterEtag(p);
  let job = inflight.get(etag);
  if (!job) {
    job = render(p, etag).finally(() => inflight.delete(etag));
    inflight.set(etag, job);
  }
  return job;
}

async function render(p: Poster, etag: string): Promise<{ png: Buffer; etag: string }> {
  const file = path.join(CACHE_DIR, `poster-${etag}.png`);
  try {
    return { png: await readFile(file), etag };
  } catch {
    // not cached yet
  }
  const svg = await satori((await tree(p)) as never, { width: WIDTH, height: HEIGHT, fonts: await posterFonts() });
  const png = await sharp(await background())
    .resize(WIDTH, HEIGHT, { fit: "cover", position: "centre" })
    .composite([{ input: BLACK_OVERLAY }, { input: Buffer.from(svg) }])
    .png(POSTER_PNG)
    .toBuffer();
  await mkdir(CACHE_DIR, { recursive: true });
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tmp, png);
  await rename(tmp, file);
  return { png, etag };
}
