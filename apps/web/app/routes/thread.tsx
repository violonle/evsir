import { Link, useLoaderData } from "react-router";
import type { ThreadDetail, ThreadSummary } from "@evsir/contracts/intelligence";
import type { Route } from "./+types/thread";
import { loadOr404 } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { EmptyState } from "../components/ui/Page";
import { IconArrowLeft } from "../components/icons";
import { CATEGORY_LABELS } from "@evsir/contracts/taxonomy";
import { monthDayTime } from "../lib/format";
import { loadPremiumAccess } from "../lib/membership.server";
import { PremiumAccessWall } from "../features/membership/PremiumAccessWall";
import { IntelligenceTabs } from "../features/intelligence/IntelligenceTabs";

export async function loader({ params, request }: Route.LoaderArgs) {
  const access = await loadPremiumAccess(request);
  if (!access.allowed) return { gated: true as const, access };
  const data = await loadOr404<ThreadDetail>(`/api/site/threads/${encodeURIComponent(params.slug)}`, {
    signal: request.signal,
    headers: { cookie: request.headers.get("cookie") ?? "" },
  });
  return { gated: false as const, access, data };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return pageMeta({ title: loaderData && !loaderData.gated ? loaderData.data.thread.name : "新闻脉络", description: loaderData && !loaderData.gated ? loaderData.data.thread.description : "高级会员可使用新闻脉络。", path: `/threads/${loaderData && !loaderData.gated ? loaderData.data.thread.slug : ""}`, noindex: !loaderData || loaderData.gated });
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

const GROUP: Record<ThreadSummary["group"], string> = { company: "公司 / 品牌", field: "技术", genre: "事件" };

export default function ThreadPage() {
  const result = useLoaderData<typeof loader>();
  if (result.gated) return <PremiumAccessWall access={result.access} title="新闻脉络详情" description="按时间追踪实体关联的精选报道和行业进展。" returnTo="/threads" />;
  const { thread, signals } = result.data;
  return (
    <div className="pb-10">
      <IntelligenceTabs active="threads" />
      <Link to="/threads" className="mb-5 mt-4 inline-flex items-center gap-1.5 text-[12.5px] text-ink-3 hover:text-accent"><IconArrowLeft size={15} />全部脉络</Link>
      <header className="border-b border-line pb-5">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-accent">新闻脉络 / 实体详情</p>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <h1 className="editorial-headline text-[28px] leading-tight text-ink sm:text-[32px]">{thread.name}</h1>
          <span className="border border-line px-2 py-1 text-[10.5px] text-ink-4">{GROUP[thread.group]}</span>
        </div>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-3">{thread.description}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-ink-4">
          <span>{thread.itemCount} 条精选信号</span>
          {thread.latestAt && <time dateTime={thread.latestAt}>最近更新 {monthDayTime(thread.latestAt)}</time>}
          <Link to={`/graph/${encodeURIComponent(thread.slug)}`} className="text-accent hover:underline">查看图谱关系</Link>
        </div>
      </header>
      {signals.length === 0 ? (
        <div className="mt-5 border border-line bg-surface"><EmptyState title="暂无公开精选信号">该实体的精选报道发布后，会按时间串联在这里。</EmptyState></div>
      ) : (
        <ol className="mt-4">
          {signals.map((item, index) => (
            <li key={item.id} className="relative grid grid-cols-[78px_16px_minmax(0,1fr)] gap-x-2 border-b border-line-soft py-4 last:border-b-0 sm:grid-cols-[96px_20px_minmax(0,1fr)] sm:gap-x-3">
              <time dateTime={item.publishedAt ?? item.timelineAt} className="mono pt-0.5 text-[11px] text-ink-4">{monthDayTime(item.publishedAt ?? item.timelineAt)}</time>
              <span aria-hidden="true" className="relative flex justify-center"><span className="absolute bottom-[-17px] top-2 w-px bg-line-strong last:hidden" /><span className={`relative mt-1 size-2 ${index === 0 ? "bg-accent" : "bg-line-strong"}`} /></span>
              <article className="grid min-w-0 grid-cols-[minmax(0,1fr)_72px] gap-3 sm:grid-cols-[minmax(0,1fr)_100px] sm:gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 text-[10.5px] text-ink-4">
                    {item.category && <span className="font-semibold text-accent">{CATEGORY_LABELS[item.category]}</span>}
                    <span>{item.source.name}</span>
                    {item.score !== null && <span className="mono">评分 {item.score}</span>}
                  </div>
                  <Link to={`/items/${encodeURIComponent(item.id)}`} className="mt-1.5 block text-[14px] font-semibold leading-relaxed text-ink hover:text-accent">{item.title}</Link>
                  {item.summary && <p className="mt-1 line-clamp-3 text-[12.5px] leading-relaxed text-ink-3">{item.summary}</p>}
                  {item.tags.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{item.tags.slice(0, 4).map((tag) => <span key={tag} className="border border-line px-1.5 py-0.5 text-[10px] text-ink-4">{tag}</span>)}</div>}
                </div>
                {item.media?.[0] && <Link to={`/items/${encodeURIComponent(item.id)}`} aria-label={`查看：${item.title}`}><img src={item.media[0].url} srcSet={item.media[0].srcSet} alt="" loading="lazy" className="aspect-square size-[72px] object-cover ring-1 ring-line-soft sm:size-[100px]" /></Link>}
              </article>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
