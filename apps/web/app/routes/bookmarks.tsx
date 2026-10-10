import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Presence } from "../components/ui/Presence";
import { IconBookmark, IconClose } from "../components/icons";
import { buttonClass } from "../components/ui/Controls";
import { useReader } from "../lib/reader-context";
import { fullDateTime, shortSourceName } from "../lib/format";
import { pageMeta } from "../lib/seo";

interface Bookmark { kind: "article" | "story" | "daily"; id: string; bookmarkId: string; title: string; summary: string | null; sourceName: string; publishedAt: string; savedAt: string; href: string; }

export function meta() { return pageMeta({ title: "我的收藏", description: "保存的汽车行业情报。", path: "/bookmarks", noindex: true }); }

export default function BookmarksPage() {
  const { reader, csrf, loading: readerLoading, refresh, setBookmarked } = useReader();
  const [items, setItems] = useState<Bookmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (readerLoading) return;
    if (!reader) { setLoading(false); return; }
    const controller = new AbortController();
    fetch("/api/member/bookmarks", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as { bookmarks?: Bookmark[]; resources?: Bookmark[]; detail?: string };
        if (!response.ok) throw new Error(data.detail ?? "收藏暂时无法加载。");
        setItems([...(data.bookmarks ?? []), ...(data.resources ?? [])].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt)));
      })
      .catch((reason: unknown) => { if (!controller.signal.aborted) { setError(true); setMessage(reason instanceof Error ? reason.message : "收藏暂时无法加载。"); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reader, readerLoading]);

  async function remove(item: Bookmark) {
    if (!csrf) return;
    try {
      const path = item.kind === "article"
        ? `/api/member/bookmarks/${encodeURIComponent(item.id)}`
        : `/api/member/resource-bookmarks/${item.kind}/${encodeURIComponent(item.id)}`;
      const response = await fetch(path, { method: "DELETE", headers: { "x-csrf-token": csrf } });
      if (!response.ok) throw new Error("取消收藏失败，请刷新后重试。");
      setItems((current) => current.filter((entry) => entry.bookmarkId !== item.bookmarkId));
      setBookmarked(item.bookmarkId, false);
    } catch (reason) {
      setError(true); setMessage(reason instanceof Error ? reason.message : "取消收藏失败。");
    }
  }

  function exportBookmarks() {
    const blob = new Blob([JSON.stringify({
      version: 3,
      articles: items.filter((item) => item.kind === "article").map((item) => item.id),
      resources: items.filter((item) => item.kind !== "article").map((item) => ({ kind: item.kind, id: item.id })),
    }, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `evsir2-bookmarks-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function importBookmarks(file?: File) {
    if (!file || !csrf) return;
    setBusy(true); setMessage(null); setError(false);
    try {
      const text = await file.text();
      if (text.length > 2_000_000) throw new Error("文件过大（上限 2,000,000 字符）。");
      const bundle = JSON.parse(text) as { version?: unknown; articles?: unknown; resources?: unknown };
      if (bundle.version !== 3 || !Array.isArray(bundle.articles) || !Array.isArray(bundle.resources)) throw new Error("文件格式不正确。");
      const response = await fetch("/api/member/bookmarks/import", { method: "POST", headers: { "Content-Type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ articles: bundle.articles, resources: bundle.resources }) });
      const data = await response.json() as { detail?: string; added?: number; skipped?: number };
      if (!response.ok) throw new Error(data.detail ?? "导入失败。");
      await refresh();
      const latest = await fetch("/api/member/bookmarks", { cache: "no-store" });
      const result = await latest.json() as { bookmarks?: Bookmark[]; resources?: Bookmark[] };
      if (!latest.ok) throw new Error("导入完成，但收藏列表暂时无法刷新。");
      setItems([...(result.bookmarks ?? []), ...(result.resources ?? [])].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt)));
      setMessage(`导入完成：新增 ${data.added ?? 0} 条，跳过 ${data.skipped ?? 0} 条。`);
    } catch (reason) {
      setError(true); setMessage(reason instanceof Error ? reason.message : "导入失败。");
    } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  if (readerLoading || loading) return <div className="py-12 text-[13px] text-ink-3">正在加载收藏…</div>;
  if (!reader) return (
    <div className="mx-auto mt-8 max-w-[640px] rounded-card border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
      <IconBookmark size={22} className="mx-auto text-ink-4" />
      <h1 className="mt-3 text-[22px] font-semibold text-ink">同步你的收藏</h1>
      <p className="mt-2 text-[13px] text-ink-3">登录后可跨设备保存和查看汽车行业情报。</p>
      <div className="mt-5 flex justify-center gap-2"><Link to="/sign-in?return=%2Fbookmarks" className={buttonClass("primary")}>登录</Link><Link to="/sign-up?return=%2Fbookmarks" className={buttonClass("secondary")}>注册</Link></div>
    </div>
  );

  return (
    <div className="pb-12">
      <header className="flex items-end justify-between border-b border-line pb-4 pt-4 lg:pt-1">
        <div><h1 className="text-[24px] font-semibold leading-[1.3] text-ink">收藏</h1><p className="mt-1.5 text-[13px] text-ink-3">已保存到 {reader.email} 账户。</p></div>
        <div className="flex items-center gap-3">
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(event) => void importBookmarks(event.target.files?.[0])} />
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="text-[12px] text-ink-3 hover:text-accent disabled:opacity-60">导入</button>
          {items.length > 0 && <button type="button" onClick={exportBookmarks} className="text-[12px] text-ink-3 hover:text-accent">导出</button>}
          <span className="mono text-[12px] text-ink-4">{items.length}</span>
        </div>
      </header>
      <Presence show={!!message} enter="anim-notice-in" exit="anim-fade-out" duration={160}><p role={error ? "alert" : "status"} className={`mt-3 text-[12.5px] ${error ? "text-hot" : "text-ink-3"}`}>{message}</p></Presence>
      {items.length === 0 ? (
        <div className="mt-4 flex flex-col items-center rounded-card border border-dashed border-line-strong px-6 py-12 text-center">
          <IconBookmark size={20} className="text-ink-4" /><p className="mt-3 text-[13px] text-ink-3">还没有收藏内容。打开一条情报，点击书签按钮即可保存。</p>
          <Link to="/" className="mt-4 text-[12.5px] font-medium text-accent hover:text-accent-ink">去看精选 →</Link>
        </div>
      ) : (
        <ul className="mt-3 lg:space-y-3">
          {items.map((item) => <li key={item.bookmarkId} className="relative border-b border-line-soft py-4 lg:card lg:px-[18px] lg:py-[15px] lg:card-hover">
            <div className="flex items-center gap-2 text-[12.5px] text-ink-4">
              <span className="shrink-0 text-accent">{item.kind === "story" ? "热点事件" : item.kind === "daily" ? "汽车日报" : "文章"}</span>
              <span className="min-w-0 truncate text-ink-3">{shortSourceName(item.sourceName)}</span>
              {item.publishedAt && <span className="num shrink-0">· {fullDateTime(item.publishedAt)}</span>}
              <button type="button" aria-label="取消收藏" title="取消收藏" onClick={() => void remove(item)} className="relative z-10 -my-1 ml-auto grid size-7 shrink-0 place-items-center rounded-full text-ink-4 transition-colors hover:bg-bg-sunk hover:text-ink"><IconClose size={14} /></button>
            </div>
            <h2 className="mt-1.5 text-[16px] font-[650] leading-[1.55] text-ink"><Link to={item.href} className="transition-colors after:absolute after:inset-0 after:content-[''] hover:text-accent">{item.title}</Link></h2>
            {item.summary && <p className="mt-1.5 line-clamp-2 text-[14px] leading-[1.75] text-ink-3">{item.summary}</p>}
          </li>)}
        </ul>
      )}
    </div>
  );
}
