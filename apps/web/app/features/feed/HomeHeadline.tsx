import { Link } from "react-router";
import { CATEGORY_LABELS } from "@evsir/contracts/taxonomy";
import type { HomeHeadline as HomeHeadlineData } from "@evsir/contracts/site";
import { ShareLinkButton, SourceLine, StarButton } from "./parts";

function dayLabel(value: string | null): string {
  if (!value) return "收录";
  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", timeZone: "Asia/Shanghai" }).format(new Date(value));
}

function scoreLabel(score: number | null): string {
  if (score === null) return "暂缺";
  if (score >= 85) return "极高";
  if (score >= 70) return "高";
  if (score >= 50) return "中";
  return "低";
}

export function HomeHeadline({ item }: { item: HomeHeadlineData }) {
  const title = item.title;
  const image = item.channel === "x"
    ? item.x?.media.find((media) => media.kind === "image") ?? item.x?.media[0]
    : item.media?.[0];
  const why = item.whyItMatters[0] ?? item.summary ?? "精选信号，查看详情了解完整分析。";
  const momentumNote = item.whyItMatters[1]
    ?? (item.trendScore !== null ? `趋势得分 ${Math.round(item.trendScore)}。` : "趋势得分暂缺。");

  return (
    <article className="mb-7 border-b border-line pb-6 sm:mb-9 sm:pb-8" data-home-headline={item.id}>
      <header className="mb-3 flex min-w-0 items-center gap-2 text-[12px] text-ink-4 sm:mb-5">
        <span className="shrink-0 rounded-control bg-hot px-2 py-1 text-[10.5px] font-bold tracking-[0.12em] text-[#231306]">头条</span>
        <SourceLine item={item} className="text-ink-3" />
        <span className="shrink-0">·</span>
        <time className="shrink-0 whitespace-nowrap" dateTime={item.publishedAt ?? item.timelineAt}>
          {dayLabel(item.publishedAt ?? item.timelineAt)}
        </time>
      </header>

      <Link to={`/items/${encodeURIComponent(item.id)}`} className="group block">
        <h1 className="editorial-headline w-full text-[27px] leading-[1.28] text-ink transition-colors group-hover:text-accent sm:text-[34px] lg:text-[42px] xl:text-[48px]">
          {title}
        </h1>
      </Link>

      <div className="mt-3 grid grid-cols-1 items-stretch gap-4 sm:mt-4 lg:grid-cols-[minmax(0,1fr)_112px] lg:gap-5 xl:grid-cols-[minmax(0,1fr)_160px] xl:gap-8">
        <div className="min-w-0">
          <div className={`grid items-start gap-3 sm:gap-4 ${image ? "grid-cols-[minmax(0,1fr)_minmax(112px,0.7fr)] sm:grid-cols-[minmax(0,1fr)_minmax(180px,0.7fr)]" : "grid-cols-1"}`}>
            <Link to={`/items/${encodeURIComponent(item.id)}`} className="group block min-w-0">
              <p className="line-clamp-3 text-[14px] leading-[1.8] text-ink-3 transition-colors group-hover:text-ink-2 sm:text-[15px]">
                {item.summary ?? item.reason ?? title}
              </p>
            </Link>
            {image && (
              <Link to={`/items/${encodeURIComponent(item.id)}`} aria-label={`打开头条：${title}`} className="relative block aspect-[4/3] overflow-hidden border border-line-soft bg-bg-sunk sm:aspect-[16/10]">
                <img src={image.poster ?? image.url} srcSet={image.srcSet} sizes="(min-width: 640px) 34vw, 100vw" width={image.width ?? undefined} height={image.height ?? undefined} alt={image.alt ?? ""} className="size-full object-cover" />
              </Link>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2 text-[12px]">
            {item.category && <Link to={`/all?category=${item.category}`} className="border border-accent px-2 py-1 font-medium text-accent hover:bg-accent-soft">{CATEGORY_LABELS[item.category]}</Link>}
            {item.tags.slice(0, 3).map((tag) => <Link key={tag} to={`/all?tag=${encodeURIComponent(tag)}`} className="border border-line px-2 py-1 text-ink-3 hover:border-line-strong hover:text-ink">{tag}</Link>)}
            <span className="ml-auto flex items-center gap-1">
              <StarButton item={item} />
              <ShareLinkButton item={item} />
            </span>
          </div>
        </div>

        <aside className="hidden self-stretch flex-col items-center justify-center rounded-panel bg-accent-softer px-5 text-center lg:flex">
          <div className="text-[8px] font-semibold tracking-[0.1em] text-ink-4 sm:text-[10px] xl:text-[11px]">信号评分</div>
          <div className="num mt-2 text-[38px] font-bold leading-none text-accent xl:text-[48px]">{item.score === null ? "—" : Math.round(item.score)}</div>
          <div className="mt-1.5 text-[12px] font-medium text-ink-3">{scoreLabel(item.score)}</div>
          <Link to={`/items/${encodeURIComponent(item.id)}`} className="mt-3 hidden items-center gap-1.5 text-[11px] font-semibold text-ink hover:text-accent sm:inline-flex xl:mt-5 xl:text-[12px]">查看详情 <span aria-hidden="true">→</span></Link>
        </aside>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:mt-7 sm:gap-4">
        <section className="min-w-0 rounded-[18px] bg-accent-soft p-3 sm:p-5">
          <h2 className="text-[11px] font-semibold tracking-[0.15em] text-ink-3">为何重要</h2>
          <p className="mt-1.5 break-words text-[12px] leading-5 text-ink sm:text-[14px] sm:leading-6">{why}</p>
        </section>
        <section className="min-w-0 rounded-[18px] bg-bg-sunk p-3 sm:p-5">
          <h2 className="text-[11px] font-semibold tracking-[0.15em] text-ink-3">动量备注</h2>
          <p className="mt-1.5 break-words text-[12px] leading-5 text-ink sm:text-[14px] sm:leading-6">{momentumNote}</p>
        </section>
      </div>
    </article>
  );
}
