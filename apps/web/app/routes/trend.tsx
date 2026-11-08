import { Link, useLoaderData } from "react-router";
import type { TrendDetail, TrendReportPeriod, TrendReportsView } from "@evsir/contracts/intelligence";
import type { Route } from "./+types/trend";
import { apiGet, loadOr404 } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { EmptyState } from "../components/ui/Page";
import { IconArrowLeft } from "../components/icons";
import { Sparkline } from "../features/hot/Sparkline";
import { CATEGORY_LABELS } from "@evsir/contracts/taxonomy";
import { monthDayTime, relativeTime, shortSourceName } from "../lib/format";
import { loadPremiumAccess } from "../lib/membership.server";
import { PremiumAccessWall } from "../features/membership/PremiumAccessWall";

export async function loader({ params, request }: Route.LoaderArgs) {
  const access = await loadPremiumAccess(request);
  if (!access.allowed) return { gated: true as const, access };
  const [trend, reports] = await Promise.all([
    loadOr404<TrendDetail>(`/api/site/trends/${encodeURIComponent(params.slug)}`, { signal: request.signal, headers: { cookie: request.headers.get("cookie") ?? "" } }),
    apiGet<TrendReportsView>(`/api/site/trends/${encodeURIComponent(params.slug)}/reports`, {
      signal: request.signal,
      headers: { cookie: request.headers.get("cookie") ?? "" },
    }),
  ]);
  return { gated: false as const, access, trend, reports };
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData || loaderData.gated) return pageMeta({ title: "行业趋势", description: "高级会员专享行业趋势详情。", path: "/trends", noindex: true });
  return pageMeta({ title: loaderData.trend.trend.name, description: loaderData.trend.trend.description, path: `/trends/${loaderData.trend.trend.slug}` });
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

const directionLabel = { up: "上升", down: "回落", flat: "持平", new: "新出现" } as const;
const REPORT_PERIOD: Record<TrendReportPeriod, string> = { seven_days: "7 天", thirty_days: "30 天", ninety_days: "90 天", one_eighty_days: "180 天" };

export default function TrendPage() {
  const result = useLoaderData<typeof loader>();
  if (result.gated) return <PremiumAccessWall access={result.access} title="趋势详情" description="高级会员可查看趋势走势、相关精选信号与趋势报告。" returnTo="/trends" />;
  const { trend, developments, signals } = result.trend;
  const { reports } = result;
  return (
    <div className="pb-10">
      <Link to="/trends" className="mb-5 inline-flex items-center gap-1.5 text-[12.5px] text-ink-3 hover:text-accent"><IconArrowLeft size={15} />全部趋势</Link>
      <header className="border-b border-line pb-5">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-accent">行业趋势 / 主题</p>
        <h1 className="editorial-headline mt-2 text-[28px] leading-tight text-ink sm:text-[32px]">{trend.name}</h1>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-3">{trend.description}</p>
      </header>

      <section className="mt-5 border border-line bg-surface p-4 sm:p-5" aria-label="近十四日精选动态数量">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[12px] text-ink-4">精选动态 · 最近 7 日 / 前 7 日</p>
            <p className="mt-1 text-[22px] font-semibold text-ink"><span className="mono">{trend.recentCount}</span><span className="mx-2 text-ink-4">/</span><span className="mono text-[17px] text-ink-3">{trend.previousCount}</span></p>
          </div>
          <span className="border border-line px-2 py-1 text-[11px] text-ink-3">{directionLabel[trend.direction]}{trend.changePercent === null ? "" : ` · ${trend.changePercent > 0 ? "+" : ""}${trend.changePercent}%`}</span>
        </div>
        <Sparkline values={trend.dailyCounts.map((day) => day.count)} className="mt-5 h-24 w-full text-accent" stretch ariaLabel={`${trend.name}近十四日精选动态数量`} />
        <div className="mt-2 grid grid-cols-7 text-[10px] text-ink-4">
          {trend.dailyCounts.filter((_, i) => [0, 2, 4, 6, 8, 10, 13].includes(i)).map((day) => <span key={day.date}>{day.date.slice(5)}</span>)}
        </div>
      </section>

      {reports.reports.length > 0 && (
        <section className="mt-8" aria-labelledby="trend-reports">
          <div className="flex items-baseline justify-between border-b border-line pb-2">
            <h2 id="trend-reports" className="text-[15px] font-semibold text-ink">趋势情报报告</h2>
            <span className="text-[11.5px] text-ink-4">基于已发布精选信号</span>
          </div>
          {!reports.premium ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border border-line bg-bg-sunk p-4">
              <div><p className="text-[13px] font-semibold text-ink">高级会员可阅读趋势研判与前瞻</p><p className="mt-1 text-[11.5px] text-ink-3">报告按趋势主题和时间范围整理，并引用支撑信号。</p></div>
              <Link to="/pricing" className="rounded-control bg-hot px-3 py-2 text-[12px] font-semibold text-[#231306] hover:opacity-85">查看订阅方案</Link>
            </div>
          ) : (
            <ol className="divide-y divide-line border-b border-line">
              {reports.reports.map((report) => report.content && (
                <li key={`${report.period}-${report.generatedAt}`} className="py-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-4"><span className="font-semibold text-accent">{REPORT_PERIOD[report.period]} 报告</span><time dateTime={report.generatedAt}>{monthDayTime(report.generatedAt)}</time><span>修订 v{report.revision}</span><span className="ml-auto mono text-ink-3">趋势强度 {report.content.trendScore}</span></div>
                  <p className="mt-2 text-[13px] leading-[1.8] text-ink-2">{report.content.summary}</p>
                  {report.content.keyCompanies.length > 0 && <p className="mt-2 text-[11.5px] text-ink-3">涉及主体：{report.content.keyCompanies.join("、")}</p>}
                  {report.content.keyEvents.length > 0 && <ul className="mt-2 space-y-1 border-l border-line-strong pl-3 text-[11.5px] text-ink-3">{report.content.keyEvents.map((event) => <li key={event.itemId}><Link to={`/items/${encodeURIComponent(event.itemId)}`} className="hover:text-accent">{event.title}</Link><span className="ml-2 text-ink-4">{event.sourceName}</span></li>)}</ul>}
                  {report.content.futureOutlook && <div className="mt-3 border border-line bg-bg-sunk p-3"><h3 className="text-[10px] font-semibold tracking-[0.12em] text-ink-3">前瞻与待验证</h3><p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{report.content.futureOutlook}</p></div>}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      <section className="mt-8" aria-labelledby="trend-signals">
        <div className="flex items-baseline justify-between border-b border-line pb-2">
          <h2 id="trend-signals" className="text-[15px] font-semibold text-ink">趋势信号</h2>
          <span className="text-[11.5px] text-ink-4">{signals.length} 条精选内容</span>
        </div>
        {signals.length === 0 ? (
          <div className="mt-3 border border-line"><EmptyState title="近期没有精选信号" /></div>
        ) : (
          <ol className="divide-y divide-line">
            {signals.map((item) => (
              <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_68px] items-center gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_84px] sm:gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-ink-4">
                    {item.category && <span className="font-semibold text-accent">{CATEGORY_LABELS[item.category]}</span>}
                    <span>{shortSourceName(item.source.name)}</span><span aria-hidden="true">·</span>
                    <time dateTime={item.publishedAt ?? item.timelineAt}>{monthDayTime(item.publishedAt ?? item.timelineAt)}</time>
                  </div>
                  <Link to={`/items/${encodeURIComponent(item.id)}`} className="mt-1.5 line-clamp-2 block text-[14px] font-semibold leading-[1.55] text-ink hover:text-accent">{item.title}</Link>
                  {item.summary && <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-ink-3">{item.summary}</p>}
                </div>
                {item.media?.[0] ? <Link to={`/items/${encodeURIComponent(item.id)}`} aria-label={`阅读：${item.title}`}><img src={item.media[0].url} srcSet={item.media[0].srcSet} alt="" loading="lazy" className="size-[68px] object-cover ring-1 ring-line-soft sm:size-[84px]" /></Link> : <span className="text-right font-mono text-[12px] text-hot">{item.score ?? "—"}</span>}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="mt-8" aria-labelledby="trend-developments">
        <div className="flex items-baseline justify-between border-b border-line pb-2">
          <h2 id="trend-developments" className="text-[15px] font-semibold text-ink">相关事件</h2>
          {trend.latestAt && <time dateTime={trend.latestAt} className="text-[11.5px] text-ink-4">最近更新 {relativeTime(trend.latestAt)}</time>}
        </div>
        {developments.length === 0 ? (
          <div className="mt-3 border border-line"><EmptyState title="近期没有相关精选事件" /></div>
        ) : (
          <ol className="divide-y divide-line-soft">
            {developments.map((entry) => (
              <li key={entry.key} className="py-4">
                <Link to={entry.storyPublicId ? `/story/${entry.storyPublicId}` : `/items/${entry.latestArticleId}`} className="text-[14px] font-semibold leading-relaxed text-ink hover:text-accent">{entry.title}</Link>
                {entry.summary && <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-ink-3">{entry.summary}</p>}
                <p className="mt-2 text-[11px] text-ink-4">{relativeTime(entry.latestAt)} · {entry.reportCount} 篇精选报道</p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
