import { SITE } from "@evsir/industry/site";
import { CATEGORY_LABELS } from "@evsir/contracts/taxonomy";
import { beijingDate } from "@evsir/contracts/time";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLoaderData, useNavigate } from "react-router";
import type { Route } from "./+types/item";
import type { SiteItemDetail } from "@evsir/contracts/site";
import { loadOr404 } from "../lib/api.server";
import { breadcrumbLd, pageMeta, siteUrl, titled } from "../lib/seo";
import { fullDateTime, shortSourceName } from "../lib/format";
import { markRead } from "../lib/local-state";
import { SocialIdentity, socialPlatform } from "../components/ui/SocialPlatform";
import { SelectedBadge } from "../components/ui/Badge";
import { PillTabs } from "../components/ui/Tabs";
import { RightRail, RightRailSection } from "../components/ui/Page";
import { StarButton } from "../features/feed/parts";
import { GroupSources } from "../features/feed/ReadingGroup";
import { StoryFollowups } from "../features/item/StoryFollowups";
import { MediaGallery } from "../features/item/MediaGallery";
import { ReaderOpinions } from "../features/item/ReaderOpinions";
import { TrendVote } from "../features/item/TrendVote";
import { RelatedSignalList } from "../features/item/RelatedSignalList";
import { QuotedPost } from "../features/item/QuotedPost";
import { SharePanel } from "../features/item/SharePanel";
import PosterSheet from "../features/item/PosterSheet";
import { IconArrowLeft, IconDownload, IconExternal, IconShare } from "../components/icons";

export async function loader({ params, request }: Route.LoaderArgs) {
  const item = await loadOr404<SiteItemDetail>(`/api/site/items/${encodeURIComponent(params.id)}`, { signal: request.signal });
  return { item };
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [{ title: titled("内容不存在") }, { name: "robots", content: "noindex" }];
  const { item } = loaderData;
  return pageMeta({
    title: item.title,
    description: item.summary ?? undefined,
    path: `/items/${item.id}`,
    image: `/og/items/${item.id}.png`,
    type: "article",
    noindex: !item.indexable,
    jsonLd: breadcrumbLd([
      { name: SITE.name, path: "/" },
      { name: item.selected ? "精选" : "全部动态", path: item.selected ? "/" : "/all" },
      { name: item.title, path: `/items/${item.id}` },
    ]),
  });
}

export function headers() {
  return { "Cache-Control": "public, max-age=0, s-maxage=600, stale-while-revalidate=120" };
}

/** A 2px accent line across the top that follows long bodies. */
function ReadingProgress() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (ref.current) ref.current.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0})`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);
  return <div ref={ref} aria-hidden="true" className="fixed inset-x-0 top-0 z-50 h-[2px] origin-left scale-x-0 bg-accent transition-transform duration-150 ease-out" />;
}

function monthDay(iso: string): string {
  const [, month, day] = beijingDate(iso).split("-").map(Number) as [number, number, number];
  return `${month}月${day}日`;
}

export default function ItemPage() {
  const { item } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const hasTranslation = item.hasTranslation;
  const lang = item.bodyLanguage;
  const [posterRequested, setPosterRequested] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [sharePanelOpen, setSharePanelOpen] = useState(false);
  useEffect(() => markRead(item.id), [item.id]);
  const closePoster = useCallback(() => setPosterOpen(false), []);
  const closeSharePanel = useCallback(() => setSharePanelOpen(false), []);
  const openPoster = () => {
    setPosterRequested(true);
    setPosterOpen(true);
  };

  const bodyHtml = lang === "zh" ? (item.body?.zh ?? item.body?.original) : (item.body?.original ?? item.body?.zh);
  const bodyLabel = !item.body ? null : lang === "zh" && item.body.zhKind === "translation" ? "正文 · AI 翻译" : lang === "original" && hasTranslation ? "正文 · 原文" : "正文";
  const isX = item.channel === "x" && !!item.x;
  const platform = socialPlatform(item.source);
  const isSocial = isX || !!platform;
  const publishedIso = item.publishedAt ?? item.discoveredAt;
  const publishedLabel = item.publishedAt ? "发布时间" : "收录时间";
  const overviewSource = isX
    ? `${item.x!.authorName} (@${item.x!.handle})`
    : shortSourceName(item.source.name);
  const summaryOnly = item.readingMode === "summary-only";
  const articleMedia = item.media ?? [];
  const hasSummaryVisual = !!item.summary || (!isX && articleMedia.length > 0);
  const showOutline = item.outline.length >= 3;
  const originalLabel = isX ? "在 X 查看原推" : "阅读原文";
  const score = item.score === null ? null : Math.round(item.score);
  const scoreTone = "text-hot";

  const related = item.relatedStories.filter((s) => s.publicId !== item.story?.publicId);

  const back = () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate(item.selected ? "/" : "/all");
  };
  const backButton = (
    <button type="button" onClick={back} className="-ml-1.5 inline-flex h-8 items-center gap-1.5 rounded-full px-1.5 text-[14px] text-ink-2 transition-colors hover:text-ink lg:text-[13px] lg:text-ink-3">
      <IconArrowLeft size={16} /> 返回
    </button>
  );
  const actions = (
    <div className={`mt-6 grid ${item.markdownAvailable ? "grid-cols-[minmax(max-content,1fr)_minmax(max-content,1fr)_44px_minmax(max-content,1fr)]" : "grid-cols-[minmax(max-content,1fr)_minmax(max-content,1fr)_44px]"} items-center gap-3 border-b border-line pb-6`}>
      <a
        href={item.links.original}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={originalLabel}
        className="inline-flex h-11 w-full min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-control border border-ink bg-bg-sunk px-0.5 text-[12px] font-medium text-ink transition-colors hover:bg-hot hover:text-[#231306] sm:gap-2 sm:px-5 sm:text-[14px]"
      >
        {isX ? <><span className="sm:hidden">原推</span><span className="hidden sm:inline">{originalLabel}</span></> : originalLabel} <IconExternal size={14} />
      </a>
      <button
        type="button"
        aria-label="分享给好友 / 朋友圈海报"
        onClick={() => setSharePanelOpen(true)}
        className="inline-flex h-11 w-full min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-control border border-line-strong bg-bg-sunk px-1.5 text-[13px] font-medium text-ink-2 transition-colors hover:border-ink-4 hover:text-ink sm:gap-2 sm:px-4"
      >
        <IconShare size={15} /><span className="sm:hidden">分享</span><span className="hidden sm:inline">分享给好友 / 朋友圈海报</span>
      </button>
      <span className="size-11 shrink-0 rounded-control border border-line-strong"><StarButton item={item} size={42} className="rounded-control" /></span>
      {item.markdownAvailable && (
        <a
          href={`/items/${item.id}/markdown`}
          download
          aria-label="下载 Markdown"
          className="inline-flex h-11 w-full min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-control border border-line-strong px-0.5 text-[12px] font-medium text-ink-2 transition-colors hover:border-ink-4 hover:text-ink sm:gap-2 sm:px-4 sm:text-[13px]"
        >
          <IconDownload size={15} /> 下载 Markdown
        </a>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-[var(--page-max-reading)] pb-8">
      {item.body && <ReadingProgress />}

      <div className="grid grid-cols-1 gap-8 pt-4 xl:grid-cols-[minmax(0,7fr)_minmax(280px,3fr)] xl:gap-8 2xl:gap-10">
        <div className="min-w-0">
          <article className="min-w-0">
            {backButton}

            {platform ? (
              <div className="mb-5 mt-4 flex min-w-0 items-start justify-between gap-3 border-b border-line pb-5">
                <SocialIdentity source={item.source} detail />
                <time dateTime={publishedIso} className="shrink-0 whitespace-nowrap pt-1 text-[12.5px] text-ink-4">{monthDay(publishedIso)}</time>
              </div>
            ) : (
              <div className="mb-5 mt-3 flex items-center justify-between gap-3 border-b border-line pb-3 text-[12.5px] text-ink-3">
                <div className="flex min-w-0 items-center gap-2 overflow-hidden">
                  {item.category && !isSocial && <><span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" /><span className="shrink-0 font-semibold">{CATEGORY_LABELS[item.category]}</span><span className="text-ink-4" aria-hidden="true">·</span></>}
                  <span className="truncate">{isX ? item.x!.authorName : shortSourceName(item.source.name)}</span>
                  {isX && <span className="shrink-0">· @{item.x!.handle} · X</span>}
                </div>
                <time dateTime={publishedIso} className="shrink-0 whitespace-nowrap">{monthDay(publishedIso)}</time>
              </div>
            )}

            {isSocial ? (
              <>
                {item.socialTitle && <h1 className="mt-6 text-[24px] font-bold leading-[1.4] sm:text-[30px]">{item.socialTitle}</h1>}
                {item.socialTitle ? (<div className="mt-4 whitespace-pre-line text-[15px] leading-[1.85] text-ink-3">{item.summary ? (item.summary.length > 300 ? `${item.summary.slice(0, 300)}…` : item.summary) : "请前往原文查看。"}</div>) : bodyHtml ? (
                  <div className="prose mt-6 text-[16px] leading-[1.85] text-ink" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
                ) : (
                  <div className="mt-6 text-[15px] leading-[1.85] text-ink-3">{platform && item.summary?.startsWith("原文摘录：") && <p className="whitespace-pre-line">{item.summary}</p>}<p className="mt-3">请前往原文查看全文。</p></div>
                )}
                {isX && item.x!.media.length > 0 && <MediaGallery media={item.x!.media} postUrl={item.links.original} />}
                {isX && item.x!.quoted?.text && <QuotedPost quoted={item.x!.quoted} original={lang === "original"} />}
                {!isX && articleMedia.length > 0 && <MediaGallery media={articleMedia} postUrl={item.links.original} maxItems={9} />}
                {actions}
              </>
            ) : (<>
            <div className="mt-2">
              <h1 className="text-[27px] font-bold leading-[1.35] tracking-[-0.015em] text-ink sm:text-[36px] sm:leading-[1.3]">{item.title}</h1>
              {!isX && item.originalTitle && <p className="mt-2.5 text-[14px] leading-relaxed text-ink-4">{item.originalTitle}</p>}
            </div>

            {item.scoreBreakdown ? (
              <div className="mt-5 flex items-end justify-between border-b border-line pb-5">
                <div className="flex items-end gap-x-12 sm:gap-x-20">
                  {([
                    ["重要性", item.scoreBreakdown.importance],
                    ["新颖性", item.scoreBreakdown.novelty],
                    ["趋势性", item.scoreBreakdown.trend],
                    ["时效性", item.scoreBreakdown.recency],
                  ] as const).map(([label, value]) => (
                    <div key={label} className="min-w-0 whitespace-nowrap">
                      <div className="text-[9px] font-semibold tracking-[0.08em] text-ink-4 sm:text-[10px]">{label}</div>
                      <div className="mt-1 font-mono text-[12px] font-semibold text-ink-2 sm:text-[13px]">{Math.round(value)}</div>
                    </div>
                  ))}
                </div>
                <div className="min-w-max border-l border-line pl-7 text-right sm:pl-8">
                  <div className="whitespace-nowrap text-[9px] font-semibold tracking-[0.04em] text-ink-3 sm:text-[10px] sm:tracking-[0.08em]">综合评分</div>
                  <div className="mt-0.5 whitespace-nowrap font-mono leading-none tabular-nums">
                    <span className={`text-[18px] font-bold ${scoreTone} sm:text-[27px]`}>{score ?? "—"}</span>
                    {score !== null && <span className="ml-0.5 text-[8px] font-medium text-ink-4 sm:ml-1 sm:text-[10px]">/ 100</span>}
                  </div>
                  {item.selected && <span className="mt-1 inline-block"><SelectedBadge /></span>}
                </div>
              </div>
            ) : score !== null || item.selected ? (
              <div className="mt-5 flex justify-end border-b border-line pb-5">
                <div className="text-right">
                  {score !== null && (
                    <>
                      <div className="text-[10px] font-semibold tracking-[0.08em] text-ink-3">综合评分</div>
                      <div className="mt-0.5 whitespace-nowrap font-mono leading-none tabular-nums">
                        <span className={`text-[27px] font-bold ${scoreTone}`}>{score}</span>
                        <span className="ml-1 text-[10px] font-medium text-ink-4">/ 100</span>
                      </div>
                    </>
                  )}
                  {item.selected && <span className="mt-1 inline-block"><SelectedBadge /></span>}
                </div>
              </div>
            ) : null}

            {hasSummaryVisual && (
              <section className="mt-7">
                <h2 className="text-[11px] font-semibold tracking-[0.16em] text-ink-3">{summaryOnly ? "摘要" : "AI 导读"}</h2>
                <div className={`mt-3 grid items-stretch gap-4 ${!isX && articleMedia.length > 0 ? "grid-cols-[minmax(0,1fr)_112px] sm:grid-cols-[minmax(0,1fr)_190px]" : "grid-cols-1"}`}>
                  <div className="flex min-w-0 flex-col">
                    {item.summary && <p className="text-[15px] leading-[1.85] text-ink sm:text-[16px]">{item.summary}</p>}
                    {item.tags.length > 0 && (
                      <div className="mt-auto flex flex-wrap gap-2 pt-[3.7rem]">
                        {item.tags.slice(0, 8).map((tag) => (
                          <Link key={tag} to={`/all?tag=${encodeURIComponent(tag)}`} className="border border-line px-3 py-1 text-[12px] text-ink-3 transition-colors hover:border-accent hover:text-accent">
                            {tag}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                  {!isX && articleMedia.length > 0 && (
                    <MediaGallery media={articleMedia.slice(0, 1)} postUrl={item.links.original} className="mt-0 w-full max-w-[190px] self-start justify-self-end [&_button]:rounded-control [&_a]:rounded-control" />
                  )}
                </div>
              </section>
            )}

            {item.whyItMatters.length > 0 && (
              <section className="mt-7 border-t border-line pt-5">
                <h2 className="text-[11px] font-semibold tracking-[0.16em] text-ink-3">为何重要</h2>
                <ul className="mt-3 space-y-2">
                  {item.whyItMatters.map((point, index) => (
                    <li key={`${index}-${point}`} className="flex gap-2 text-[14px] leading-[1.75] text-ink-2">
                      <span className="mt-0.5 text-accent" aria-hidden="true">•</span>
                      {point}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {!hasSummaryVisual && item.tags.length > 0 && (
              <div className="mt-7 flex flex-wrap gap-2">
                {item.tags.slice(0, 8).map((tag) => (
                  <Link key={tag} to={`/all?tag=${encodeURIComponent(tag)}`} className="border border-line px-3 py-1 text-[12px] text-ink-3 transition-colors hover:border-accent hover:text-accent">
                    {tag}
                  </Link>
                ))}
              </div>
            )}

            {item.reason && !summaryOnly && (
              <section className="mt-7 border-t border-line pt-5">
                <h2 className="text-[11px] font-semibold tracking-[0.16em] text-ink-3">推荐理由</h2>
                <p className="mt-3 text-[14px] leading-[1.8] text-ink-2">{item.reason}</p>
              </section>
            )}

            {actions}

            {showOutline && (
              <section className="border-b border-line py-5">
                <h2 className="text-[11px] font-semibold tracking-[0.16em] text-ink-3">本文目录</h2>
                <nav aria-label="本文目录" className="mt-3">
                  <ol className="grid gap-x-5 gap-y-1 sm:grid-cols-2">
                    {item.outline.map((entry) => (
                      <li key={entry.id}>
                        <a href={`#${entry.id}`} className={`block py-1 text-[13px] leading-snug text-ink-3 transition-colors hover:text-accent ${entry.level > 2 ? "pl-3" : ""}`}>
                          {entry.text}
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>
              </section>
            )}

            {item.group && item.group.reportCount > 1 && (
              <div className="mt-5">
                <GroupSources group={item.group} parentId={item.id} />
              </div>
            )}

            {summaryOnly && <p className="mt-7 border border-line bg-bg-sunk px-4 py-3 text-[13.5px] leading-relaxed text-ink-3">应来源方要求，这里只提供摘要与原文入口。完整内容请阅读原文。</p>}

            {item.body && bodyHtml && (
              <section className="mt-8 border-t border-line pt-5">
                <div className="mb-6 flex items-center justify-between gap-3">
                  <span className="text-[12px] text-ink-4">{bodyLabel}</span>
                  {hasTranslation && (
                    <PillTabs
                      size="xs"
                      layoutId="item-body-lang"
                      label="正文语言"
                      active={lang}
                      items={[
                        { key: "zh", label: "中文", prefetch: "intent", replace: true, to: `/items/${item.id}` },
                        { key: "original", label: "原文", prefetch: "intent", replace: true, to: `/items/${item.id}/original` },
                      ]}
                    />
                  )}
                </div>
                {hasTranslation && lang === "zh" && !item.body.complete && (
                  <p className="mb-5 border border-line bg-bg-sunk px-3 py-2 text-[13px] text-ink-3">译文尚不完整，完整内容请切换到原文。</p>
                )}
                <div className="prose" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
              </section>
            )}

            {isX && item.x!.media.length > 0 && <MediaGallery media={item.x!.media} postUrl={item.links.original} />}
            {isX && item.x!.quoted?.text && <QuotedPost quoted={item.x!.quoted} original={lang === "original"} />}

            </>)}

            {item.story && <StoryFollowups story={item.story} currentId={item.id} />}

            {related.length > 0 && (
              <section className="mt-8 border-t border-line pt-5">
                <h2 className="mb-2 text-[14px] font-semibold text-ink">相关事件</h2>
                <ul className="divide-y divide-line-soft">
                  {related.map((story) => (
                    <li key={story.publicId}>
                      <Link to={`/story/${story.publicId}`} className="block py-2.5 text-[14px] text-ink-2 hover:text-accent">{story.title}</Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </article>
          <ReaderOpinions signalId={item.id} />
          <TrendVote signalId={item.id} />
        </div>

        <RightRail className="space-y-3 pt-2 lg:!border-l-0 lg:!pl-0">
          <RightRailSection quiet className="home-rail-panel" title="概览">
            <dl className="space-y-1 text-[12px]">
              <div className="flex items-start justify-between gap-4 py-2.5 first:pt-0">
                <dt className="shrink-0 text-ink-4">来源</dt>
                <dd className="min-w-0 break-words text-right text-ink-2">{overviewSource}</dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-ink-4">{publishedLabel}</dt>
                <dd className="text-right text-ink-2"><time dateTime={publishedIso}>{fullDateTime(publishedIso)}</time></dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-ink-4">分类</dt>
                <dd className="text-right text-ink-2">{item.category ? CATEGORY_LABELS[item.category] : "未分类"}</dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-2.5 last:pb-0">
                <dt className="shrink-0 text-ink-4">综合评分</dt>
                <dd className="font-semibold text-right text-hot">{item.score === null ? "暂无" : Math.round(item.score)}</dd>
              </div>
            </dl>
          </RightRailSection>
          <RightRailSection quiet className="home-rail-panel" title="相关信号">
            <RelatedSignalList signals={item.relatedSignals} />
          </RightRailSection>
        </RightRail>
      </div>

      <SharePanel
        open={sharePanelOpen}
        title={item.title}
        summary={item.summary ?? ""}
        url={`${siteUrl()}/items/${item.id}`}
        onClose={closeSharePanel}
        onPoster={openPoster}
      />
      {posterRequested && (
        <PosterSheet id={item.id} title={item.title} open={posterOpen} onClose={closePoster} />
      )}
    </div>
  );
}
