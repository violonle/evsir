import type { FeedItemSummary } from "@evsir/contracts/site";
import { CATEGORY_LABELS } from "@evsir/contracts/taxonomy";
import { Link } from "react-router";
import { beijingDate } from "@evsir/contracts/time";
import { shortSourceName } from "../../lib/format";
import { ShareLinkButton, StarButton } from "../feed/parts";

function timeAgo(value: string): string {
  const published = new Date(value).getTime();
  const hours = Math.floor((Date.now() - published) / 36e5);
  if (hours < 1) return "刚刚";
  if (hours < 24) return `${hours}小时前`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}天前`;
  const date = beijingDate(value);
  const [, month, day] = date.split("-").map(Number) as [number, number, number];
  return `${month}月${day}日`;
}

function scoreLabel(score: number): string {
  if (score >= 85) return "极高";
  if (score >= 70) return "高";
  if (score >= 50) return "中";
  return "低";
}

const CATEGORY_TONES: Record<string, string> = {
  industry_economy: "#9a7635",
  vehicle_news: "#55739a",
  smart_driving_cabin: "#6f6595",
  powertrain_chassis: "#4d8062",
  digital_it: "#667085",
  ai: "#2f6f61",
};

export function RelatedSignalList({ signals }: { signals: FeedItemSummary[] }) {
  if (signals.length === 0) {
    return <p className="py-5 text-[12px] leading-relaxed text-ink-4">暂无同类公开信号</p>;
  }

  return (
    <div>
      {signals.map((signal) => {
        const image = signal.media?.[0] ?? signal.x?.media?.[0];
        const at = signal.publishedAt ?? signal.timelineAt;
        const score = signal.score === null ? null : Math.round(signal.score);
        const category = signal.category ? CATEGORY_LABELS[signal.category] : "未分类";
        const tone = CATEGORY_TONES[signal.category ?? ""] ?? "#2f6f61";

        return (
          <article key={signal.id} className="group border-b border-line-soft py-3 transition-colors">
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-3">
              <div className="flex min-w-0 items-center gap-1.5 truncate">
                <span className="h-1.5 w-1.5 shrink-0 rounded-[1px]" style={{ backgroundColor: tone }} />
                <span className="truncate font-medium">{category}</span>
                <span className="shrink-0 text-ink-4">·</span>
                <span className="truncate">{shortSourceName(signal.source.name)}</span>
              </div>
              <time dateTime={at} suppressHydrationWarning className="shrink-0 whitespace-nowrap">{timeAgo(at)}</time>
            </div>

            <div className="flex items-start gap-2.5">
              <Link to={`/items/${signal.id}`} className="block min-w-0 flex-1">
                <h3 className="line-clamp-2 text-[15px] font-semibold leading-[1.5] text-[#1e4e79] transition-colors hover:text-[var(--link)] dark:text-[#9fbad5] sm:text-[14px] sm:leading-snug">
                  {signal.title}
                </h3>
              </Link>
              {image && (
                <Link to={`/items/${signal.id}`} aria-label={`查看信号图片：${signal.title}`} className="shrink-0">
                  <img
                    src={image.poster ?? image.url}
                    srcSet={image.srcSet}
                    sizes="64px"
                    width={image.width ?? undefined}
                    height={image.height ?? undefined}
                    alt={image.alt ?? ""}
                    loading="lazy"
                    decoding="async"
                    className="h-12 w-16 rounded-sm object-cover transition-opacity hover:opacity-90"
                  />
                </Link>
              )}
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-xs font-bold text-accent">{score ?? "—"}</span>
                {score !== null && <span className="text-[10px] text-ink-3">{scoreLabel(score)}</span>}
              </div>
              <div className="flex items-center gap-2 text-ink-3">
                <StarButton item={signal} size={24} className="!h-4 !w-4 !rounded-none !border-0 !bg-transparent !p-0 text-ink-3 hover:text-ink" />
                <ShareLinkButton item={signal} size={24} className="!h-4 !w-4 !p-0 text-ink-3 hover:text-ink" />
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
