// One report in a feed. Mobile titles use the full card width; summaries and thumbnails share the row below.
import { memo, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { IntentLink } from "../../components/ui/IntentLink";
import type { GroupInfo, FeedItemSummary, TimelineFilters } from "@evsir/contracts/site";
import { CATEGORY_LABELS } from "@evsir/contracts/taxonomy";
import { SelectedBadge } from "../../components/ui/Badge";
import { socialPlatform } from "../../components/ui/SocialPlatform";
import { ScoreLabel } from "../../components/ui/Score";
import { ShareLinkButton, SourceLine, StarButton } from "./parts";
import { GroupDevelopments, GroupSources, LatestDevelopment } from "./ReadingGroup";
import { QuotedLine } from "../item/QuotedPost";

export interface FeedItemProps {
  item: FeedItemSummary;
  group?: GroupInfo | null;
  filters?: TimelineFilters;
  read?: boolean;
  onOpen?: (id: string) => void;
  /** Show category and tags under the text (全部动态, topics, search). */
  showTags?: boolean;
}

/** Measure the rendered text so the link appears only when two lines actually truncate it. */
function SocialPostPreview({ item, read, onOpen }: { item: FeedItemSummary; read: boolean; onOpen: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [truncated, setTruncated] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setTruncated(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [item.postText]);
  return (
    <div className="mt-2">
      <p ref={ref} className={`line-clamp-2 whitespace-pre-line break-words text-[15px] leading-[1.75] ${read ? "text-ink-4" : "text-ink"}`}>
        <IntentLink to={`/items/${item.id}`} onClick={onOpen} className="after:absolute after:inset-0 after:content-['']">
          {(item.socialTitle ? item.summary : item.postText) || (socialPlatform(item.source) && item.summary?.startsWith("原文摘录：") ? item.summary : "原文暂不可用，请查看详情。") }
        </IntentLink>
      </p>
      {truncated && <Link to={`/items/${item.id}`} onClick={onOpen} className="relative z-10 mt-1 inline-block text-[13px] text-accent hover:underline">查看更多</Link>}
    </div>
  );
}

export const FeedItem = memo(function FeedItem({ item, group, filters, read = false, onOpen, showTags = false }: FeedItemProps) {
  const isX = item.channel === "x" && !!item.x;
  const isSocial = isX || !!socialPlatform(item.source);
  const newsImage = !isSocial ? item.media?.[0] : undefined;
  const socialImage = isX ? item.x?.media[0] : isSocial ? item.media?.[0] : undefined;
  const open = () => onOpen?.(item.id);
  const showSources = !!group && (group.additionalSourceCount > 0 || (group.developmentCount <= 1 && group.reportCount > 1));
  const showDevelopments = !!group?.story && group.developmentCount > 1;
  const tags = showTags ? item.tags.slice(0, 3) : [];

  return (
    <article className="relative min-w-0 lg:card lg:card-hover lg:px-[18px] lg:pb-[14px] lg:pt-[15px]" data-item-id={item.id}>
      <header className="flex min-h-[18px] items-center gap-2 text-[12.5px] leading-[18px] text-ink-4">
        <SourceLine item={item} className="text-ink-4" prominent={isSocial} />
        {item.selected && (
          <span className="hidden lg:inline-flex">
            <SelectedBadge />
          </span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-2">
          <span className="hidden lg:inline-flex">
            <ScoreLabel score={item.score} />
          </span>
          <span className="lg:hidden">
            <ScoreLabel score={item.score} compact />
          </span>
          <span className="-my-1 hidden lg:inline-flex">
            <StarButton item={item} />
          </span>
          <ShareLinkButton item={item} />
        </span>
      </header>

      {isSocial ? (
        <div className="flex min-w-0 items-start gap-3">
          <div className="min-w-0 flex-1">{item.socialTitle && <h3 className="mt-2 line-clamp-2 text-[17px] font-bold leading-[1.5]"><IntentLink to={`/items/${item.id}`} onClick={open}>{item.socialTitle}</IntentLink></h3>}<SocialPostPreview item={item} read={read} onOpen={open} /></div>
          {socialImage && (
            <Link to={`/items/${item.id}`} onClick={open} aria-label="打开帖子查看图片" className="relative z-10 mt-2 block h-[76px] w-[96px] shrink-0 overflow-hidden rounded-tile border border-line-soft bg-bg-sunk sm:h-[90px] sm:w-[120px]">
              <img src={socialImage.poster ?? socialImage.url} srcSet={socialImage.srcSet} sizes="(min-width: 640px) 120px, 96px" alt={socialImage.alt ?? ""} loading="lazy" decoding="async" className="size-full object-cover" />
            </Link>
          )}
        </div>
      ) : newsImage ? (
        <div className="mt-2 min-w-0 lg:grid lg:grid-cols-[minmax(0,1fr)_148px] lg:gap-x-4">
          <h3 className={`line-clamp-2 text-[17px] font-bold leading-[1.55] ${read ? "text-ink-4" : "text-ink"} lg:col-span-2 lg:row-start-1 lg:line-clamp-none lg:font-[650]`}>
            <IntentLink to={`/items/${item.id}`} onClick={open} className="after:absolute after:inset-0 after:content-['']">
              {item.title}
            </IntentLink>
          </h3>
          <div className="mt-1.5 flex min-w-0 items-start gap-3 lg:contents">
            {item.summary && <p className="min-w-0 flex-1 line-clamp-3 text-[14.5px] leading-[1.75] text-ink-3 lg:col-start-1 lg:row-start-2 lg:mt-2 lg:text-[15px]">{item.summary}</p>}
            <Link to={`/items/${item.id}`} onClick={open} aria-label={`打开文章并查看图片：${item.title}`} className={`relative z-10 block h-[89px] w-[118px] shrink-0 overflow-hidden rounded-control border border-line-soft bg-bg-sunk lg:col-start-2 lg:row-start-2 lg:h-[111px] lg:w-[148px] ${item.summary ? "lg:mt-2" : "lg:mt-0"}`}>
              <img
                src={newsImage.poster ?? newsImage.url}
                srcSet={newsImage.srcSet}
                sizes="(min-width: 1024px) 148px, 118px"
                width={newsImage.width ?? undefined}
                height={newsImage.height ?? undefined}
                alt={newsImage.alt ?? ""}
                loading="lazy"
                decoding="async"
                className="size-full object-cover"
              />
            </Link>
          </div>
        </div>
      ) : (
        <>
          <h3 className={`mt-2 line-clamp-2 text-[17px] font-bold leading-[1.55] lg:line-clamp-none lg:font-[650] ${read ? "text-ink-4" : "text-ink"}`}>
            <IntentLink to={`/items/${item.id}`} onClick={open} className="after:absolute after:inset-0 after:content-['']">
              {item.title}
            </IntentLink>
          </h3>
          {item.summary && <p className="mt-1.5 line-clamp-3 text-[14.5px] leading-[1.75] text-ink-3 lg:mt-2 lg:text-[15px]">{item.summary}</p>}
        </>
      )}

      {isX && item.x!.quoted?.text && <QuotedLine quoted={item.x!.quoted} />}

      {(tags.length > 0 || (showTags && !isSocial && item.category)) && (
        <div className="relative z-10 mt-2 hidden flex-wrap gap-x-2.5 gap-y-1 text-[12px] text-ink-4 lg:flex">
          {showTags && !isSocial && item.category && (
            <Link to={`/all?category=${item.category}`} className="hover:text-accent">
              {CATEGORY_LABELS[item.category]}
            </Link>
          )}
          {tags.map((t) => (
            <Link key={t} to={`/all?tag=${encodeURIComponent(t)}`} className="hover:text-accent">
              #{t}
            </Link>
          ))}
        </div>
      )}

      {group && <LatestDevelopment group={group} />}
      {(showSources || showDevelopments) && (
        <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-1">
          {showSources && <GroupSources group={group!} filters={filters} parentId={item.id} />}
          {showDevelopments && <GroupDevelopments group={{ ...group!, story: group!.story! }} filters={filters} parentId={item.id} />}
        </div>
      )}

      {item.reason && (
        <div className="mt-2.5 rounded-control bg-bg-sunk px-3 py-2 dark:bg-bg-muted/60 lg:mt-3 lg:rounded-none lg:border-t lg:border-line-soft lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-3 lg:dark:bg-transparent">
          <p className="line-clamp-2 text-[13px] leading-[1.65] text-ink-3 lg:line-clamp-none lg:leading-[1.75] lg:text-note">推荐理由：{item.reason}</p>
        </div>
      )}
    </article>
  );
});
