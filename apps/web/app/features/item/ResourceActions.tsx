import { lazy, Suspense, useCallback, useState, type MouseEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { IconBookmark, IconShare } from "../../components/icons";
import { useReader } from "../../lib/reader-context";
import PosterSheet from "./PosterSheet";

const SharePanel = lazy(() => import("./SharePanel").then((module) => ({ default: module.SharePanel })));

type ResourceKind = "story" | "daily";

/** Account-synced sharing and saving for public story and daily-report resources. */
export function ResourceActions({
  kind,
  id,
  title,
  summary,
  url,
  size = 30,
  className = "",
}: {
  kind: ResourceKind;
  id: string;
  title: string;
  summary: string;
  url: string;
  size?: number;
  className?: string;
}) {
  const { reader, csrf, loading, bookmarkIds, refresh, setBookmarked } = useReader();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [shareRequested, setShareRequested] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const bookmarkId = `${kind}:${id}`;
  const saved = bookmarkIds.has(bookmarkId);
  const posterSrc = kind === "story"
    ? `/og/posters/story/${encodeURIComponent(id)}.png?v=content-poster-2026-10-04.3`
    : `/og/posters/daily/${encodeURIComponent(id)}.png?v=content-poster-2026-10-03.5`;
  const downloadName = kind === "story" ? `evsir2-story-${id}.png` : `evsir2-daily-${id}.png`;
  const closeShare = useCallback(() => setShareOpen(false), []);
  const closePoster = useCallback(() => setPosterOpen(false), []);
  const openPoster = useCallback(() => setPosterOpen(true), []);

  const openShare = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setShareRequested(true);
    setShareOpen(true);
  };

  const toggleBookmark = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!reader) {
      navigate(`/sign-in?return=${encodeURIComponent(`${pathname}${search}`)}`);
      return;
    }
    if (!csrf) return;
    setBusy(true);
    setFailed(false);
    void fetch(`/api/member/resource-bookmarks/${kind}/${encodeURIComponent(id)}`, {
      method: saved ? "DELETE" : "POST",
      headers: { "x-csrf-token": csrf },
    }).then(async (response) => {
      if (response.status === 401) {
        await refresh();
        navigate(`/sign-in?return=${encodeURIComponent(`${pathname}${search}`)}`);
        return;
      }
      if (!response.ok) throw new Error("resource bookmark failed");
      setBookmarked(bookmarkId, !saved);
    }).catch(() => setFailed(true)).finally(() => setBusy(false));
  };

  return (
    <>
      <div className={`relative z-10 inline-flex shrink-0 items-center gap-1.5 ${className}`}>
        <button type="button" onClick={openShare} aria-label={kind === "story" ? "分享热点事件" : "分享日报"} title={kind === "story" ? "分享事件" : "分享日报"} style={{ width: size, height: size }} className="inline-flex items-center justify-center rounded-control text-ink-4 transition-colors hover:bg-bg-sunk hover:text-ink-2">
          <IconShare size={Math.round(size * 0.58)} />
        </button>
        <button type="button" onClick={toggleBookmark} aria-pressed={saved} aria-label={failed ? "收藏失败，请重试" : saved ? "取消收藏" : "收藏"} title={failed ? "收藏失败，请重试" : saved ? "取消收藏" : "收藏"} disabled={loading || busy} style={{ width: size, height: size }} className={`inline-flex items-center justify-center rounded-control transition-colors disabled:opacity-60 ${saved ? "text-accent" : "text-ink-4 hover:bg-bg-sunk hover:text-ink-2"}`}>
          <IconBookmark size={Math.round(size * 0.6)} filled={saved} />
        </button>
      </div>
      {shareRequested && (
        <Suspense fallback={null}>
          <SharePanel open={shareOpen} title={title} summary={summary} url={url} onClose={closeShare} onPoster={openPoster} />
        </Suspense>
      )}
      <PosterSheet id={id} title={title} open={posterOpen} onClose={closePoster} src={posterSrc} downloadName={downloadName} aspect={kind === "story" ? "9/14" : "3/4"} />
    </>
  );
}
