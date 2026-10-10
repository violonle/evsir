import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/intelligence-analyst";
import { RightRailSection, WideLayout } from "../components/ui/Page";
import { buttonClass } from "../components/ui/Controls";
import { PremiumAccessWall } from "../features/membership/PremiumAccessWall";
import { AnalystConsole } from "../features/intelligence/AnalystConsole";
import { loadPremiumAccess } from "../lib/membership.server";
import { useReader } from "../lib/reader-context";
import { pageMeta } from "../lib/seo";

export async function loader({ request }: Route.LoaderArgs) {
  return { access: await loadPremiumAccess(request) };
}

export function meta() {
  return pageMeta({ title: "AI 分析师", description: "查询当前汽车行业情报，并获取带引用的分析。", path: "/intelligence/analyst", noindex: true });
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export default function AnalystPage() {
  const { access } = useLoaderData<typeof loader>();
  const { reader, loading: readerLoading } = useReader();
  const membershipAllowed = access.allowed || reader?.plan === "premium";
  const analystEnabled = reader?.plan === "premium" ? reader.capabilities.analystEnabled : access.plans.premium.analystEnabled;

  if (!membershipAllowed) {
    if (readerLoading) return <div className="mx-auto w-full max-w-[var(--page-max-wide)] py-12 text-[13px] text-ink-3">正在确认会员资格…</div>;
    return <PremiumAccessWall access={access} title="AI 分析师" description="Query the current news intelligence layer and get a cited analyst read." returnTo="/intelligence/analyst" />;
  }

  if (!analystEnabled) return (
    <section className="mx-auto my-10 w-full max-w-[var(--page-max-wide)] rounded-card border border-line bg-surface p-6 text-center">
      <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-4">会员方案权益</p>
      <h1 className="mt-2 text-[23px] font-semibold text-ink">AI 分析师暂未包含在当前方案中</h1>
      <p className="mt-2 text-[13px] leading-6 text-ink-3">后台已关闭当前方案的 AI 分析权限；如需调整，请联系管理员。</p>
      <Link to="/pricing" className={`${buttonClass("primary")} mt-5`}>查看会员方案</Link>
    </section>
  );

  return (
    <WideLayout
      aside={(
        <div className="grid gap-8 md:grid-cols-2">
          <RightRailSection title="Scope">
            <p className="text-[12.5px] leading-6 text-ink-3">The analyst reads indexed signals, trends, and trend reports. It does not replace source articles or external diligence.</p>
          </RightRailSection>
          <RightRailSection title="Best Queries">
            <p className="text-[12.5px] leading-6 text-ink-3">Ask about market shifts, competitive pressure, weak signals, and monitoring priorities.</p>
          </RightRailSection>
        </div>
      )}
    >
      <div className="min-w-0">
        <header className="border-y border-line py-6 sm:py-8">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-ink-4">AI ANALYST</p>
          <h1 className="editorial-headline mt-2.5 text-[28px] leading-tight text-ink sm:text-[34px]">Ask the Signal Corpus</h1>
          <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-ink-3">Query the current news intelligence layer and get a cited analyst read.</p>
        </header>
        <div className="mt-5">
          <AnalystConsole />
        </div>
      </div>
    </WideLayout>
  );
}
