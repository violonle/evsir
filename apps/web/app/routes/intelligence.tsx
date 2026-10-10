import { Link, useLoaderData } from "react-router";
import type { TopicTrend } from "@evsir/contracts/intelligence";
import type { Route } from "./+types/intelligence";
import { RightRailSection, WideLayout } from "../components/ui/Page";
import { buttonClass } from "../components/ui/Controls";
import { apiGet } from "../lib/api.server";
import { loadPremiumAccess } from "../lib/membership.server";
import { pageMeta } from "../lib/seo";
import { PremiumAccessWall } from "../features/membership/PremiumAccessWall";

interface TrendReportCard {
  id: number;
  trendSlug: string;
  trendName: string;
  period: string;
  summary: string;
  futureOutlook: string;
  trendScore: number;
  generatedAt: string;
}

const PERIOD_LABELS: Record<string, string> = {
  seven_days: "近 7 天",
  thirty_days: "近 30 天",
  ninety_days: "近 90 天",
  one_eighty_days: "近 180 天",
};
const DIRECTION_LABELS: Record<TopicTrend["direction"], string> = { up: "上升", down: "回落", flat: "持平", new: "新出现" };

export async function loader({ request }: Route.LoaderArgs) {
  const access = await loadPremiumAccess(request);
  if (!access.allowed) return { gated: true as const, access };
  const headers = { cookie: request.headers.get("cookie") ?? "" };
  const [trendData, reportData] = await Promise.all([
    apiGet<{ trends: TopicTrend[] }>("/api/site/trends", { signal: request.signal, headers }),
    apiGet<{ reports: TrendReportCard[] }>("/api/site/trend-reports?limit=12", { signal: request.signal, headers }),
  ]);
  return { gated: false as const, access, trends: trendData.trends, reports: reportData.reports };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return pageMeta({ title: "情报工作台", description: "查看近期趋势报告，进入 AI 分析师查询当前情报。", path: "/intelligence", noindex: loaderData?.gated });
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export default function IntelligencePage() {
  const result = useLoaderData<typeof loader>();
  if (result.gated) return <PremiumAccessWall access={result.access} title="情报工作台" description="浏览趋势报告，并使用高级会员专属的 AI 分析师。" returnTo="/intelligence" />;

  const rail = (
    <div className="grid gap-8 md:grid-cols-2">
      <RightRailSection title="趋势雷达">
        {result.trends.length === 0 ? (
          <p className="py-3 text-[12px] text-ink-4">暂无活跃趋势。</p>
        ) : (
          <div className="divide-y divide-line-soft">
            {result.trends.slice(0, 6).map((trend) => (
              <Link key={trend.slug} to={`/trends/${encodeURIComponent(trend.slug)}`} className="block py-3 text-ink-2 hover:text-accent">
                <span className="block truncate text-[12.5px] font-medium">{trend.name}</span>
                <span className="mt-1 block text-[10.5px] text-ink-4">
                  近 7 日 {trend.recentCount} 条 · {DIRECTION_LABELS[trend.direction]}
                </span>
              </Link>
            ))}
          </div>
        )}
      </RightRailSection>
      <RightRailSection title="AI 分析师">
        <p className="text-[12.5px] leading-relaxed text-ink-3">针对当前信号、趋势和趋势报告提出精准问题。</p>
        <Link to="/intelligence/analyst" className="mt-3 inline-flex text-[12px] font-semibold text-accent hover:underline">打开分析师 →</Link>
      </RightRailSection>
    </div>
  );

  return (
    <WideLayout aside={rail} className="pt-5 lg:pt-0">
      <div className="min-w-0">
        <header className="border-b border-line pb-5 pt-1">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-4">高级情报</p>
          <h1 className="editorial-headline mt-2 text-[28px] leading-tight text-ink sm:text-[32px]">情报工作台</h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-3">
            使用流程：①先在观察清单添加公司、话题或关键词（可选）；②系统自动采集新闻并完成翻译、分类、标签和评分；③在趋势报告中查看重点变化；④进入 AI 分析师提问，并根据引用信号核对结论。
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/watchlists" className={`${buttonClass("secondary")} justify-center`}>观察清单</Link>
            <Link to="/intelligence/analyst" className={`${buttonClass("primary")} justify-center`}>AI 分析师</Link>
          </div>
        </header>

        <section className="mt-7" aria-labelledby="intelligence-reports">
          <div className="mb-4 flex items-end justify-between gap-3">
            <h2 id="intelligence-reports" className="text-[14px] font-semibold tracking-[0.12em] text-ink-3">趋势报告</h2>
            <span className="mono text-[11px] text-ink-4">{result.reports.length} 份报告</span>
          </div>
          {result.reports.length === 0 ? (
            <div className="border-y border-line py-12 text-center text-[12.5px] text-ink-4">暂无已生成的趋势报告。情报管道导入或生成后，报告将在此显示。</div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {result.reports.map((report) => (
                <article key={report.id} className="border border-line bg-surface p-5">
                  <div className="flex items-center justify-between gap-3">
                    <Link to={`/trends/${encodeURIComponent(report.trendSlug)}`} className="text-[13px] font-semibold text-ink hover:text-accent">{report.trendName}</Link>
                    <span className="shrink-0 text-[10px] tracking-[0.1em] text-ink-4">{PERIOD_LABELS[report.period] ?? report.period}</span>
                  </div>
                  <p className="mt-3 line-clamp-4 text-[12.5px] leading-6 text-ink-3">{report.summary}</p>
                  {report.futureOutlook && <p className="mt-3 border-t border-line-soft pt-3 text-[12.5px] leading-6 text-ink-2">{report.futureOutlook}</p>}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </WideLayout>
  );
}
