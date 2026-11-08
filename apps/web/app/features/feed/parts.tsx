// Small building blocks shared by feed items, detail pages and lists.
import { lazy, Suspense, useCallback, useState, type MouseEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import type { FeedItemSummary } from "@evsir/contracts/site";
import { IconBookmark, IconShare } from "../../components/icons";
import { SourceAvatar } from "../../components/ui/SourceAvatar";
import { SocialIdentity, SocialPlatform, socialPlatform, socialSourceName } from "../../components/ui/SocialPlatform";
import { useReader } from "../../lib/reader-context";
import PosterSheet from "../item/PosterSheet";

const SharePanel = lazy(() => import("../item/SharePanel").then((module) => ({ default: module.SharePanel })));

/** "TechCrunch（RSS）" or, for X, avatar + display name + @handle. */
export function SourceLine({ item, avatarSize = 16, className = "", prominent = false }: { item: Pick<FeedItemSummary, "source" | "x" | "channel">; avatarSize?: number; className?: string; prominent?: boolean }) {
  const platform = socialPlatform(item.source);
  if (platform) {
    if (prominent) return <SocialIdentity source={item.source} />;
    const profile = item.source.weibo ?? item.source.toutiao ?? item.source.social;
    return (
      <span className={`flex min-w-0 items-center gap-1.5 ${className}`}>
        <SocialPlatform platform={platform} />
        {profile && <SourceAvatar name={profile.name} avatarUrl={profile.avatarUrl} avatarSrcSet={profile.avatarSrcSet} size={avatarSize} />}
        <span className="truncate text-ink-3">{profile?.name ?? socialSourceName(item.source.name)}</span>
        {profile && <span className="shrink-0 text-ink-4">ID {profile.uid}</span>}
      </span>
    );
  }
  if (item.channel === "x" && item.x) {
    return (
      <span className={`flex min-w-0 items-center gap-1.5 ${className}`}>
        <SourceAvatar name={item.x.authorName} avatarUrl={item.x.avatarUrl} avatarSrcSet={item.x.avatarSrcSet} size={avatarSize} />
        <span className="truncate text-ink-3">{item.x.authorName}</span>
        <span className="hidden shrink-0 text-ink-4 min-[400px]:inline">@{item.x.handle}</span>
      </span>
    );
  }
  return <span className={`min-w-0 truncate ${className}`}>{item.source.name}</span>;
}

/** Feed shares use the same panel as detail pages at every viewport size. */
export function ShareLinkButton({ item, size = 26, className = "" }: { item: Pick<FeedItemSummary, "id" | "title" | "summary">; size?: number; className?: string }) {
  const [sharePanelRequested, setSharePanelRequested] = useState(false);
  const [sharePanelOpen, setSharePanelOpen] = useState(false);
  const [posterRequested, setPosterRequested] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const closeSharePanel = useCallback(() => setSharePanelOpen(false), []);
  const closePoster = useCallback(() => setPosterOpen(false), []);
  const openPoster = useCallback(() => {
    setPosterRequested(true);
    setPosterOpen(true);
  }, []);
  const share = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setSharePanelRequested(true);
    setSharePanelOpen(true);
  };
  return (
    <>
      <button
        type="button"
        onClick={share}
        aria-label="分享文章"
        title="分享文章"
        style={{ width: size, height: size }}
        className={`relative z-10 inline-flex shrink-0 items-center justify-center rounded-control text-ink-4 transition-colors hover:bg-bg-sunk hover:text-ink-2 ${className}`}
      >
        <IconShare size={Math.round(size * 0.58)} />
      </button>
      {sharePanelRequested && (
        <Suspense fallback={null}>
          <SharePanel
            open={sharePanelOpen}
            title={item.title}
            summary={item.summary ?? ""}
            url={`/items/${encodeURIComponent(item.id)}`}
            onClose={closeSharePanel}
            onPoster={openPoster}
          />
        </Suspense>
      )}
      {posterRequested && (
        <PosterSheet id={item.id} title={item.title} open={posterOpen} onClose={closePoster} />
      )}
    </>
  );
}

/** Bookmark toggle attached to the signed-in reader account. */
export function StarButton({ item, size = 26, className = "" }: { item: Pick<FeedItemSummary, "id" | "title" | "summary" | "source" | "publishedAt" | "score" | "selected">; size?: number; className?: string }) {
  const { reader, csrf, loading, bookmarkIds, refresh, setBookmarked } = useReader();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [pulse, setPulse] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const on = bookmarkIds.has(item.id);
  return (
    <button
      type="button"
      aria-pressed={on}
      title={failed ? "收藏操作失败，请重试" : on ? "取消收藏" : "收藏"}
      disabled={loading || busy}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!reader) {
          navigate(`/sign-in?return=${encodeURIComponent(`${pathname}${search}`)}`);
          return;
        }
        if (!csrf) return;
        setBusy(true); setFailed(false);
        void fetch(`/api/member/bookmarks/${encodeURIComponent(item.id)}`, {
          method: on ? "DELETE" : "POST",
          headers: { "x-csrf-token": csrf },
        }).then(async (response) => {
          if (response.status === 401) {
            await refresh();
            navigate(`/sign-in?return=${encodeURIComponent(`${pathname}${search}`)}`);
            return;
          }
          if (!response.ok) throw new Error("bookmark failed");
          setBookmarked(item.id, !on);
          if (!on) setPulse((p) => p + 1);
        }).catch(() => setFailed(true)).finally(() => setBusy(false));
      }}
      style={{ width: size, height: size }}
      aria-label={failed ? "收藏操作失败，请重试" : on ? "取消收藏" : "收藏"}
      className={`relative z-10 inline-flex shrink-0 items-center justify-center rounded-control transition-colors duration-150 disabled:opacity-60 ${on ? "text-accent" : "text-ink-4 hover:bg-bg-sunk hover:text-ink-2"} ${className}`}
    >
      <span key={pulse} className={`flex ${pulse ? "anim-bump" : ""}`}>
        <IconBookmark size={Math.round(size * 0.6)} filled={on} />
      </span>
    </button>
  );
}
