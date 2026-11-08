import { loadPremiumAccess } from "../lib/membership.server";
import { PremiumAccessWall } from "../features/membership/PremiumAccessWall";
import { SITE, withSubject } from "@evsir/industry/site";
import { data, useLoaderData } from "react-router";
import type { Route } from "./+types/report-latest";
import type { ReportDetail, ReportNavigationEntry } from "@evsir/contracts/site";
import { loadOr404 } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { beijingDate } from "../lib/format";
import { EmptyState } from "../components/ui/Page";
import { ReportLayout } from "../features/report/ReportLayout";
import { ReportPaper } from "../features/report/ReportPaper";
import { KIND_LABEL, kindFromPath } from "../features/report/format";

export async function loader({ request }: Route.LoaderArgs) {
  const kind = kindFromPath(new URL(request.url).pathname);
  const access = kind === "daily" ? null : await loadPremiumAccess(request);
  if (access && !access.allowed) return data({ gated: true as const, kind, access }, { headers: { "Cache-Control": "private, no-store" } });
  const { index, report } = await loadOr404<{ index: ReportNavigationEntry[]; report: ReportDetail | null }>(`/api/site/reports/${kind}/latest-page`, { signal: request.signal, headers: { cookie: request.headers.get("cookie") ?? "" } });
  return data({ gated: false as const, kind, report, index, today: beijingDate(Date.now()) }, { headers: { "Cache-Control": kind === "daily" ? "public, max-age=0, s-maxage=600, stale-while-revalidate=300" : "private, no-store" } });
}

export function meta({ loaderData, location }: Route.MetaArgs) {
  const kind = loaderData?.kind ?? "daily";
  return pageMeta({
    title: withSubject(KIND_LABEL[kind]),
    description: kind === "daily" ? `${SITE.name} 每天 08:00（北京时间）发布的${withSubject("日报")}。` : kind === "weekly" ? "每周综合回顾。" : "每月盘点。",
    path: location.pathname,
    image: `/og/pages/${kind}.png`,
    noindex: loaderData?.gated,
  });
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return { "Cache-Control": loaderHeaders.get("Cache-Control") ?? "private, no-store" };
}

export default function ReportLatestPage() {
  const result = useLoaderData<typeof loader>();
  if (result.gated) return <PremiumAccessWall access={result.access} title="周报与月报" description="高级会员可阅读周报和月报。" returnTo={`/${result.kind}`} />;
  const { kind, report, index, today } = result;
  return (
    <ReportLayout kind={kind} index={index} current={report?.key ?? null} today={today}>
      {report ? <ReportPaper report={report} index={index} /> : <EmptyState title={`还没有发布${withSubject(KIND_LABEL[kind])}`}>第一期发布后会出现在这里。</EmptyState>}
    </ReportLayout>
  );
}
