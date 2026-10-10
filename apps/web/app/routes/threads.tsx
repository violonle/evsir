import { Link, useLoaderData } from "react-router";
import type { ThreadSummary } from "@evsir/contracts/intelligence";
import type { Route } from "./+types/threads";
import { apiGet } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { EmptyState } from "../components/ui/Page";
import { relativeTime } from "../lib/format";
import { loadPremiumAccess } from "../lib/membership.server";
import { PremiumAccessWall } from "../features/membership/PremiumAccessWall";
import { IntelligenceTabs } from "../features/intelligence/IntelligenceTabs";

export async function loader({ request }: Route.LoaderArgs) {
  const access = await loadPremiumAccess(request);
  if (!access.allowed) return { gated: true as const, access };
  const data = await apiGet<{ threads: ThreadSummary[] }>("/api/site/threads", { signal: request.signal, headers: { cookie: request.headers.get("cookie") ?? "" } });
  return { gated: false as const, access, ...data };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return pageMeta({ title: "新闻脉络", description: "围绕汽车企业、产品与技术，按时间追踪已发布精选信号。", path: "/threads", noindex: loaderData?.gated });
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

const GROUP: Record<ThreadSummary["group"], string> = { company: "公司 / 品牌", field: "技术", genre: "事件" };

export default function ThreadsPage() {
  const result = useLoaderData<typeof loader>();
  if (result.gated) return <PremiumAccessWall access={result.access} title="新闻脉络" description="按实体汇集精选信号，追踪企业、产品与技术的进展。" returnTo="/threads" />;
  const { threads } = result;
  return (
    <div className="pb-10">
      <IntelligenceTabs active="threads" />
      {threads.length === 0 ? (
        <div className="mt-5 border-x border-b border-line bg-surface"><EmptyState title="暂无可串联的精选动态">同一实体有两条以上已发布精选信号后，会自动形成新闻脉络。</EmptyState></div>
      ) : (
        <div className="mt-5 divide-y divide-line border-b border-line">
          {threads.map((thread) => (
            <Link key={thread.slug} to={`/threads/${encodeURIComponent(thread.slug)}`} className="group block py-5 transition-colors hover:bg-bg-sunk/35">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h2 className="truncate text-[17px] font-semibold text-ink group-hover:text-accent">{thread.name}</h2>
                    <span className="border border-line px-1.5 py-0.5 text-[10px] text-ink-4">{GROUP[thread.group]}</span>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-ink-3">{thread.description}</p>
                </div>
                <span className="shrink-0 bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent">{thread.itemCount} 篇</span>
              </div>
              {thread.preview.length > 0 && <ol className="mt-4 space-y-2.5">
                {thread.preview.map((signal, index) => (
                  <li key={signal.articleId} className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-baseline gap-2 text-[12px] text-ink-3">
                    <span className={`mono text-[10.5px] ${index === 0 ? "text-accent" : "text-ink-4"}`}>{String(index + 1).padStart(2, "0")}</span>
                    <span className="truncate">{signal.title}</span>
                    <span className="hidden shrink-0 text-[10.5px] text-ink-4 sm:block">{signal.sourceName}</span>
                  </li>
                ))}
              </ol>}
              <div className="mt-3 border-t border-line-soft pt-2.5 text-[11px] text-ink-4">
                最近更新 {thread.latestAt ? relativeTime(thread.latestAt) : "未知"}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
