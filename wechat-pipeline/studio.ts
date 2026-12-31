import http from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createStudioHandlers } from "./src/studio-handlers.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UI_PATH = path.join(__dirname, "ui", "index.html");
const PORT = Number(process.env.WECHAT_GUI_PORT || 4399);
const handlers = createStudioHandlers(__dirname);

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 6 * 1024 * 1024) throw Error("文件过大，请选择 4 MB 以内的图片");
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const pathname = url.pathname;
  try {
    if (req.method === "GET" && pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(readFileSync(UI_PATH, "utf8"));
    }
    if (req.method === "GET" && ["/desk.js","/series.js","/desk.css","/vendor/fflate.js"].includes(pathname)) {
      res.writeHead(200, {"Content-Type": pathname.endsWith(".css") ? "text/css" : "text/javascript; charset=utf-8", "Cache-Control":"no-cache"});
      return res.end(readFileSync(path.join(__dirname,"ui",pathname)));
    }
    if (req.method === "GET" && ["/assets/evsir-official.png","/assets/evsir-yellow.png","/assets/research-bg.png"].includes(pathname)) {
      res.writeHead(200,{"Content-Type":"image/png","Cache-Control":"private, max-age=3600"});
      return res.end(readFileSync(path.join(__dirname,pathname)));
    }
    if (req.method === "POST" && pathname === "/api/graph") return sendJson(res,200,await handlers.graphView(await readBody(req)));
    if (req.method === "GET" && pathname === "/api/today") return sendJson(res,200,handlers.todayTasks());
    if (req.method === "POST" && pathname === "/api/daily/format") return sendJson(res,200,await handlers.formatDaily(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/series") return sendJson(res,200,await handlers.series(await readBody(req)));
    if (req.method === "GET" && pathname === "/api/health") return sendJson(res, 200, { ok: true, studio: 4 });
    if (req.method === "GET" && pathname === "/api/config") return sendJson(res, 200, handlers.getConfig());
    if (req.method === "POST" && pathname === "/api/config") return sendJson(res, 200, handlers.updateConfig(await readBody(req)));
    if (req.method === "GET" && pathname === "/api/radar") return sendJson(res, 200, await handlers.fetchRadar());
    if (req.method === "GET" && pathname === "/api/select") return sendJson(res, 200, await handlers.fetchSelect());
    if (req.method === "POST" && pathname === "/api/brief") return sendJson(res, 200, await handlers.fetchBrief(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/brief/generate") return sendJson(res, 200, await handlers.generateBrief(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/pack") return sendJson(res, 200, await handlers.fetchPack(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/card") return sendJson(res, 200, await handlers.buildCard(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/verify") return sendJson(res, 200, handlers.verifyDraftFile(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/generate") return sendJson(res, 200, await handlers.generateArticle(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/render") return sendJson(res, 200, await handlers.renderDraft(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/images/import") return sendJson(res, 200, handlers.importImage(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/images") return sendJson(res, 200, handlers.listImages(await readBody(req)));
    if (req.method === "GET" && pathname === "/api/queue") return sendJson(res, 200, await handlers.fetchQueue(url.searchParams.get("date") ?? undefined));
    if (req.method === "POST" && pathname === "/api/queue/generate") return sendJson(res, 200, await handlers.workflowGenerate(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/queue/mark") return sendJson(res, 200, handlers.workflowMark(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/workflow/config") return sendJson(res, 200, handlers.updateWorkflowConfig(await readBody(req)));
    if (req.method === "POST" && pathname === "/api/channels") return sendJson(res, 200, await handlers.getChannels(await readBody(req)));
    if (req.method === "GET" && pathname === "/api/drafts") return sendJson(res, 200, handlers.listDrafts());
    if (req.method === "POST" && pathname === "/api/drafts/status") return sendJson(res, 200, handlers.updateDraftStatus(await readBody(req)));
    if (req.method === "GET" && pathname.startsWith("/api/drafts/")) {
      const draft = await handlers.getDraft(decodeURIComponent(pathname.slice("/api/drafts/".length)));
      return draft ? sendJson(res, 200, draft) : sendJson(res, 404, { error: "找不到该草稿文件" });
    }
    sendJson(res, 404, { error: "接口不存在" });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`EVSir 公众号可视化工作台已启动：http://127.0.0.1:${PORT}`);
});
