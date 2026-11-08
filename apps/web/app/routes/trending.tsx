import { useState } from "react";
import { Link, useLoaderData } from "react-router";
import type { MomentumSignalsResponse } from "@evsir/contracts/intelligence";
import { CATEGORY_LABELS } from "@evsir/contracts/taxonomy";
import type { Route } from "./+types/trending";
import { loadOr404 } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { monthDayTime, shortSourceName } from "../lib/format";
import { EmptyState } from "../components/ui/Page";
import { loadPremiumAccess } from "../lib/membership.server";
import { PremiumAccessDialog } from "../features/membership/PremiumAccessDialog";

export async function loader({ request }: Route.LoaderArgs) {
  const access = await loadPremiumAccess(request);
  const data = await loadOr404<MomentumSignalsResponse>("/api/site/trending", { signal: request.signal, headers: { cookie: request.headers.get("cookie") ?? "" } });
  return { access, data };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return pageMeta({ title: "热门信号", description: "按时效、趋势评分、重要性与主题关联度排序的汽车产业精选信号。", path: "/trending" });
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export default function TrendingPage() {
  const result = useLoaderData<typeof loader>();
  const [wallOpen, setWallOpen] = useState(false);
  const { signals } = result.data;
  return (
    <div className="pb-10">
      <PremiumAccessDialog open={wallOpen} onClose={() => setWallOpen(false)} title="主题趋势" description="高级会员可查看主题趋势与趋势报告。" returnTo="/trends" access={result.access} />
      <header className="pb-5 pt-5 lg:pt-1">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-accent">行业洞察 / 信号动量</p>
        <h1 className="editorial-headline mt-2 text-[28px] leading-tight text-ink sm:text-[32px]">热门信号</h1>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-3">综合趋势评分、重要性、发布时间与关联主题排序。动量用于反映信号强度，不代表市场预测。</p>
        <nav className="mt-5 inline-flex flex-wrap gap-1 rounded-full bg-bg-sunk p-1 text-[12.5px]" aria-label="趋势视图">
          <Link to="/trending" aria-current="page" className="rounded-full bg-surface px-4 py-2 font-semibold text-accent shadow-sm">热门信号</Link>
          <Link to="/trends" onClick={(event) => { if (!result.access.allowed) { event.preventDefault(); setWallOpen(true); } }} className="rounded-full px-4 py-2 text-ink-3 transition-colors hover:text-ink">主题趋势</Link>
        </nav>
      </header>
      {signals.length === 0 ? (
        <div className="mt-4 overflow-hidden rounded-panel bg-bg-sunk/60"><EmptyState title="精选信号正在积累">内容达到发布与精选条件后，会按信号动量显示在这里。</EmptyState></div>
      ) : (
        <ol className="mt-4 space-y-3">
          {signals.map(({ item, momentumScore, trendScore, importanceScore }, index) => (
            <li key={item.id} className="group grid grid-cols-[24px_minmax(0,1fr)_64px] gap-x-3 rounded-panel bg-bg-sunk/60 px-4 py-4 transition-colors hover:bg-accent-soft sm:grid-cols-[36px_minmax(0,1fr)_72px] sm:gap-x-4">
              <span className={`mono pt-0.5 text-[13px] font-semibold ${index < 3 ? "text-accent" : "text-ink-4"}`}>{String(index + 1).padStart(2, "0")}</span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-4">
                  {item.category && <span className="font-semibold text-accent">{CATEGORY_LABELS[item.category]}</span>}
                  <span>{shortSourceName(item.source.name)}</span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={item.publishedAt ?? item.timelineAt}>{monthDayTime(item.publishedAt ?? item.timelineAt)}</time>
                </div>
                <Link to={`/items/${encodeURIComponent(item.id)}`} className="mt-1.5 line-clamp-2 block text-[15px] font-semibold leading-[1.55] text-ink transition-colors group-hover:text-accent">{item.title}</Link>
                {item.summary && <p className="mt-1 line-clamp-2 text-[12.5px] leading-[1.7] text-ink-3">{item.summary}</p>}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {item.tags.slice(0, 3).map((tag) => <span key={tag} className="rounded-control bg-accent-soft px-1.5 py-0.5 text-[10.5px] text-ink-4">{tag}</span>)}
                </div>
              </div>
              <div className="col-start-3 row-start-1 flex flex-col items-end justify-center gap-2">
                {item.media?.[0] && <img src={item.media[0].url} srcSet={item.media[0].srcSet} alt="" loading="lazy" className="order-first size-[64px] shrink-0 rounded-tile object-cover ring-1 ring-line-soft sm:order-none sm:size-[68px]" />}
                <div className="text-right">
                  <div className="mono text-[20px] font-semibold leading-none text-accent">{Math.round(momentumScore)}</div>
                  <div className="mt-1 whitespace-nowrap text-[10px] text-ink-4">信号动量</div>
                  <div className="mt-1 hidden text-[10px] text-ink-4 sm:block">趋势 {Math.round(trendScore)} · 重要 {Math.round(importanceScore)}</div>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
