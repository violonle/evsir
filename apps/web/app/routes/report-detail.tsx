import { loadPremiumAccess } from "../lib/membership.server";
import { PremiumAccessWall } from "../features/membership/PremiumAccessWall";
import { SITE, withSubject } from "@evsir/industry/site";
import { data, useLoaderData } from "react-router";
import type { Route } from "./+types/report-detail";
import type { ReportDetail, ReportNavigationEntry, ReportKind } from "@evsir/contracts/site";
import { apiGet, loadOr404 } from "../lib/api.server";
import { pageMeta, titled } from "../lib/seo";
import { beijingDate } from "../lib/format";
import { ReportLayout } from "../features/report/ReportLayout";
import { ReportPaper } from "../features/report/ReportPaper";
import { KIND_LABEL, kindFromPath } from "../features/report/format";

const PATTERN: Record<ReportKind, RegExp> = {
  daily: /^\d{4}-\d{2}-\d{2}$/,
  weekly: /^\d{4}-W\d{2}$/,
  monthly: /^\d{4}-\d{2}$/,
};

export async function loader({ request, params }: Route.LoaderArgs) {
  const kind = kindFromPath(new URL(request.url).pathname);
  const key = params.key ?? "";
  const access = kind === "daily" ? null : await loadPremiumAccess(request);
  if (access && !access.allowed) return data({ gated: true as const, kind, key, access }, { headers: { "Cache-Control": "private, no-store" } });
  if (!PATTERN[kind].test(key)) throw data({ message: "not_found" }, { status: 404 });
  const [report, { items: index }] = await Promise.all([
    loadOr404<ReportDetail>(`/api/site/reports/${kind}/${key}`, { signal: request.signal, headers: { cookie: request.headers.get("cookie") ?? "" } }),
    apiGet<{ items: ReportNavigationEntry[] }>(`/api/site/reports/${kind}/navigation/${key}`, { signal: request.signal, headers: { cookie: request.headers.get("cookie") ?? "" } }),
  ]);
  return data({ gated: false as const, report, index, today: beijingDate(Date.now()) }, { headers: { "Cache-Control": kind === "daily" ? "public, max-age=0, s-maxage=3600, stale-while-revalidate=600" : "private, no-store" } });
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [{ title: titled("报告不存在") }, { name: "robots", content: "noindex" }];
  if (loaderData.gated) return pageMeta({ title: "周报与月报", description: "高级会员可阅读周报和月报。", path: `/${loaderData.kind}/${loaderData.key}`, noindex: true });
  const r = loaderData.report;
  return pageMeta({
    title: r.kind === "daily" ? `${withSubject("日报")} ${r.key}` : r.title.replace(`${SITE.name} `, `${SITE.subject} `),
    description: r.lead?.leadParagraph ?? r.overview?.slice(0, 150) ?? `${SITE.name} ${r.key} 的${withSubject(KIND_LABEL[r.kind])}。`,
    path: `/${r.kind}/${r.key}`,
    image: `/og/reports/${r.kind}/${r.key}.png`,
    type: "article",
  });
}

export function headers({ loaderHeaders }: { loaderHeaders: Headers }) {
  return { "Cache-Control": loaderHeaders.get("Cache-Control") ?? "private, no-store" };
}

export default function ReportDetailPage() {
  const result = useLoaderData<typeof loader>();
  if (result.gated) return <PremiumAccessWall access={result.access} title="周报与月报" description="高级会员可阅读周报和月报。" returnTo={`/${result.kind}/${result.key}`} />;
  const { report, index, today } = result;
  return (
    <ReportLayout kind={report.kind} index={index} current={report.key} today={today}>
      <ReportPaper report={report} index={index} />
    </ReportLayout>
  );
}
