import { Link, useLoaderData } from "react-router";
import type { TopicTrend } from "@evsir/contracts/intelligence";
import type { Route } from "./+types/trends";
import { apiGet } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { EmptyState } from "../components/ui/Page";
import { Sparkline } from "../features/hot/Sparkline";
import { loadPremiumAccess } from "../lib/membership.server";
import { PremiumAccessWall } from "../features/membership/PremiumAccessWall";

export async function loader({ request }: Route.LoaderArgs) {
  const access = await loadPremiumAccess(request);
  if (!access.allowed) return { gated: true as const, access };
  const data = await apiGet<{ trends: TopicTrend[] }>("/api/site/trends", { signal: request.signal, headers: { cookie: request.headers.get("cookie") ?? "" } });
  return { gated: false as const, access, ...data };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return pageMeta({ title: "行业趋势", description: "比较汽车与科技主题近七日的精选动态数量和前七日变化。", path: "/trends", noindex: loaderData?.gated });
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

const directionLabel = { up: "上升", down: "回落", flat: "持平", new: "新出现" } as const;

export default function TrendsPage() {
  const result = useLoaderData<typeof loader>();
  if (result.gated) return <PremiumAccessWall access={result.access} title="信号 / 趋势" description="查看精选信号动量、实体趋势变化、趋势报告和关联证据。" returnTo="/trends" />;
  const { trends } = result;
  return (
    <div className="pb-10">
      <header className="pb-5 pt-5 lg:pt-1">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-accent">行业洞察 / 03</p>
        <h1 className="editorial-headline mt-2 text-[28px] leading-tight text-ink sm:text-[32px]">行业趋势</h1>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-3">以已发布精选动态为依据，比较最近 7 日与前 7 日的主题活跃度。这里的走势表示报道量变化，不代表市场预测。</p>
        <nav className="mt-5 inline-flex flex-wrap gap-1 rounded-full bg-bg-sunk p-1 text-[12.5px]" aria-label="趋势视图">
          <Link to="/trending" className="rounded-full px-4 py-2 text-ink-3 transition-colors hover:text-ink">热门信号</Link>
          <Link to="/trends" aria-current="page" className="rounded-full bg-surface px-4 py-2 font-semibold text-accent shadow-sm">主题趋势</Link>
        </nav>
      </header>
      {trends.length === 0 ? (
        <div className="mt-4 overflow-hidden rounded-panel bg-bg-sunk/60"><EmptyState title="趋势数据正在积累">精选动态发布后会形成主题日序列和变化方向。</EmptyState></div>
      ) : (
        <ol className="mt-4 space-y-3">
          {trends.map((trend, index) => (
            <li key={trend.slug} className="overflow-hidden rounded-panel bg-bg-sunk/60 transition-colors hover:bg-accent-soft">
              <Link to={`/trends/${trend.slug}`} className="group grid grid-cols-[32px_minmax(0,1fr)_90px] items-center gap-3 px-4 py-4 sm:grid-cols-[40px_minmax(0,1fr)_120px_100px] sm:gap-4">
                <span className={`mono text-[13px] ${index < 3 ? "text-accent" : "text-ink-4"}`}>{String(index + 1).padStart(2, "0")}</span>
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold text-ink group-hover:text-accent">{trend.name}</span>
                  <span className="mt-1 block truncate text-[11.5px] text-ink-4">{trend.direction === "new" ? "前 7 日无精选动态" : `${trend.previousCount} 条 → ${trend.recentCount} 条`} · {directionLabel[trend.direction]}</span>
                </span>
                <Sparkline values={trend.dailyCounts.map((day) => day.count)} className="hidden h-8 w-[112px] text-accent sm:block" ariaLabel={`${trend.name}近十四日精选动态数量`} />
                <span className="text-right text-[11.5px] text-ink-4"><span className="mono text-[16px] text-ink">{trend.recentCount}</span><span className="block">近 7 日</span></span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
