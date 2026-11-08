import { data as withHeaders, Link, redirect, useLoaderData } from "react-router";
import type { Route } from "./+types/home";
import type { HomeInsightsResponse, TimelineResponse } from "@evsir/contracts/site";
import { isCategoryKey, isChannelKey } from "@evsir/contracts/taxonomy";
import { apiGet, loadOr404, queryString, releaseBoundCache } from "../lib/api.server";
import { listPath, organizationLd, pageMeta } from "../lib/seo";
import { Timeline } from "../features/feed/Timeline";
import { HotTopics } from "../features/feed/HotTopics";
import { HomeHeadline } from "../features/feed/HomeHeadline";
import { Sparkline } from "../features/hot/Sparkline";
import { MoreLink, RightRail, RightRailSection } from "../components/ui/Page";
import { NewsletterSubscribe } from "../components/shell/NewsletterSubscribe";
import { HomeWatchlistPanel } from "../features/watchlists/HomeWatchlistPanel";

async function optionalApi<T>(request: Promise<T>, signal: AbortSignal): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q");
  // Search lives on /all; keep the parameters so old links still land on results.
  if (q && q.trim()) throw redirect(`/all${url.search}`);
  const channelParam = url.searchParams.get("channel") ?? "all";
  const categoryParam = url.searchParams.get("category");
  const channel = isChannelKey(channelParam) ? channelParam : "all";
  const category = categoryParam && isCategoryKey(categoryParam) ? categoryParam : null;
  const tag = url.searchParams.get("tag")?.trim() || null;
  const upstream = new Headers();
  const [data, insightsResult] = await Promise.all([
    loadOr404<TimelineResponse>(`/api/site/timeline${queryString({ channel: channel === "all" ? null : channel, category, tag })}`, { responseHeaders: upstream, signal: request.signal }),
    optionalApi(apiGet<HomeInsightsResponse>("/api/site/home-insights", { signal: request.signal }), request.signal),
  ]);
  return withHeaders({
    data,
    headline: insightsResult?.headline ?? null,
    trends: insightsResult?.trends ?? [],
    topics: insightsResult?.topics ?? [],
    hotTopics: insightsResult?.hotTopics ?? [],
    insightUnavailable: !insightsResult,
    filters: { channel, category, tag, topic: null },
  }, { headers: releaseBoundCache(data.refreshAt, 30, Date.now(), upstream) });
}

export function meta({ loaderData }: Route.MetaArgs) {
  const f = loaderData?.filters;
  const path = listPath("/", { channel: f && f.channel !== "all" ? f.channel : null, category: f?.category, tag: f?.tag });
  return pageMeta({ path, jsonLd: path === "/" ? organizationLd() : undefined });
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export default function Home() {
  const { data, filters, headline, trends, topics, hotTopics, insightUnavailable } = useLoaderData<typeof loader>();
  const title = filters.tag ? `#${filters.tag}` : "精选";
  const showHeadline = filters.channel === "all" && !filters.category && !filters.tag;
  const fallbackHeadline = showHeadline ? data.cards.find((card) => card.item.selected)?.item ?? null : null;
  const homepageHeadline = headline ?? (fallbackHeadline ? {
    ...fallbackHeadline,
    whyItMatters: [fallbackHeadline.reason ?? fallbackHeadline.summary ?? "精选信号，查看详情了解完整分析。"],
    trendScore: fallbackHeadline.score,
  } : null);
  const timelineData = showHeadline && homepageHeadline
    ? { ...data, cards: data.cards.filter((card) => card.item.id !== homepageHeadline.id) }
    : data;
  return (
    <div className="pb-6">
      <div className={showHeadline ? "mb-1" : "hidden lg:block"}>
        <h1 className="editorial-headline text-[32px] font-medium leading-[1.2] text-ink">{title}</h1>
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_300px] xl:gap-8 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {showHeadline && homepageHeadline && <HomeHeadline item={homepageHeadline} />}
          {data.hot && <HotTopics entries={data.hot} />}
          {!showHeadline && <h2 className="editorial-headline mt-6 text-[24px] font-medium text-ink lg:hidden">{filters.tag ? title : "最新精选"}</h2>}
          <Timeline
            initial={timelineData}
            filters={data.filters}
            excludeItemId={showHeadline ? homepageHeadline?.id ?? null : null}
            excludeItemAt={showHeadline ? homepageHeadline?.timelineAt ?? null : null}
          />
          <div className="mt-5 xl:hidden"><NewsletterSubscribe /></div>
        </div>
        <RightRail className="hidden space-y-3 lg:!border-l-0 lg:!pl-0 xl:block">
            <RightRailSection quiet className={trends.length ? "home-rail-panel" : "px-4 py-2"} title={<span id="home-trends">趋势雷达</span>} right={<MoreLink to="/trends">更多</MoreLink>}>
              {insightUnavailable ? (
                <p className="py-5 text-[12px] leading-relaxed text-ink-4">趋势数据暂时无法加载。</p>
              ) : trends.length === 0 ? (
                <p className="py-5 text-[12px] leading-relaxed text-ink-4">精选动态积累后显示近期变化。</p>
              ) : (
                <ol>
                  {trends.slice(0, 5).map((trend) => (
                    <li key={trend.slug}>
                      <Link to={`/trends/${trend.slug}`} className="grid grid-cols-[minmax(0,1fr)_84px] items-center gap-2 py-3 group">
                        <span className="min-w-0">
                          <span className="block truncate text-[12.5px] font-medium text-ink group-hover:text-accent">{trend.name}</span>
                          <span className="mt-0.5 block text-[10.5px] text-ink-4">近 7 日 {trend.recentCount} 条{trend.direction === "new" ? " · 新出现" : ""}</span>
                        </span>
                        <Sparkline values={trend.dailyCounts.map((day) => day.count)} className="h-6 w-[84px] text-accent" ariaLabel={`${trend.name}近十四日精选动态数量`} />
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </RightRailSection>

            <RightRailSection quiet className="home-rail-panel" title={<span id="home-topics">实体索引</span>} right={<MoreLink to="/topics">全部</MoreLink>}>
              {insightUnavailable ? (
                <p className="py-5 text-[12px] leading-relaxed text-ink-4">主题数据暂时无法加载。</p>
              ) : topics.length === 0 ? (
                <p className="py-5 text-[12px] leading-relaxed text-ink-4">暂无主题。</p>
              ) : (
                <ul className="mt-2">
                  {topics.slice(0, 7).map((topic) => (
                    <li key={topic.slug}>
                      <Link to={`/topics/${topic.slug}`} className="flex items-center justify-between gap-3 rounded-control px-2 py-2 text-[12.5px] text-ink-2 transition-colors hover:bg-accent-soft hover:text-accent">
                        <span className="truncate">{topic.name}</span>
                        <span className="mono shrink-0 text-[10.5px] text-ink-4">{topic.total}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </RightRailSection>

            <RightRailSection quiet className={hotTopics.length ? "home-rail-panel" : "px-4 py-2"} title="热门话题" right={<MoreLink to="/topics">全部</MoreLink>}>
              {insightUnavailable ? (
                <p className="py-5 text-[12px] leading-relaxed text-ink-4">热门话题暂时无法加载。</p>
              ) : hotTopics.length === 0 ? (
                <p className="py-5 text-[12px] leading-relaxed text-ink-4">精选动态积累后显示热门话题。</p>
              ) : (
                <ul>
                  {hotTopics.map((topic) => (
                    <li key={topic.slug}>
                      <Link to={`/topics/${topic.slug}`} className="flex items-center justify-between gap-3 rounded-control px-2 py-2 text-[12.5px] text-ink-2 transition-colors hover:bg-accent-soft hover:text-accent">
                        <span className="truncate">{topic.name}</span>
                        <span className="mono shrink-0 text-[10.5px] text-ink-4">{topic.recent}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </RightRailSection>

            <RightRailSection quiet className="home-rail-panel" title="观察清单" right={<MoreLink to="/watchlists">管理</MoreLink>}>
              <HomeWatchlistPanel />
            </RightRailSection>

            <div className="home-rail-panel"><NewsletterSubscribe /></div>

            <div className="flex flex-wrap gap-3 px-4 pt-2 text-[11px] text-ink-4">
              <Link to="/graph" className="hover:text-accent">实体图谱 →</Link>
              <Link to="/threads" className="hover:text-accent">新闻脉络 →</Link>
            </div>
        </RightRail>
      </div>
    </div>
  );
}
