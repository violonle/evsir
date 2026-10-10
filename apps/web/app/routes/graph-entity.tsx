import { Link, useLoaderData } from "react-router";
import type { EntityGraph } from "@evsir/contracts/intelligence";
import type { Route } from "./+types/graph-entity";
import { loadOr404 } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { EmptyState } from "../components/ui/Page";
import { IconArrowLeft, IconExternal } from "../components/icons";
import { monthDayTime, relativeTime } from "../lib/format";
import { loadPremiumAccess } from "../lib/membership.server";
import { PremiumAccessWall } from "../features/membership/PremiumAccessWall";
import { IntelligenceTabs } from "../features/intelligence/IntelligenceTabs";

const TYPE_LABELS: Record<string, string> = { company: "公司", product: "产品", technology: "技术", person: "人物", event: "事件" };

export async function loader({ params, request }: Route.LoaderArgs) {
  const access = await loadPremiumAccess(request);
  if (!access.allowed) return { gated: true as const, access };
  const data = await loadOr404<EntityGraph>(`/api/site/graph/entities/${encodeURIComponent(params.id)}`, {
    signal: request.signal,
    headers: { cookie: request.headers.get("cookie") ?? "" },
  });
  return { gated: false as const, access, data };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return pageMeta({ title: loaderData && !loaderData.gated ? loaderData.data.entity.name : "实体图谱", description: loaderData && !loaderData.gated ? loaderData.data.entity.description ?? "查看实体在精选报道中的关系和图谱证据。" : "高级会员可查看图谱实体详情。", path: `/graph/${loaderData && !loaderData.gated ? loaderData.data.entity.id : ""}`, noindex: !loaderData || loaderData.gated });
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export default function GraphEntityPage() {
  const result = useLoaderData<typeof loader>();
  if (result.gated) return <PremiumAccessWall access={result.access} title="图谱实体详情" description="查看关联实体、共同报道证据与精选文章。" returnTo="/graph" />;
  const data = result.data;
  return (
    <div className="pb-10">
      <IntelligenceTabs active="graph" />
      <Link to="/graph" className="mb-5 mt-4 inline-flex items-center gap-1.5 text-[12.5px] text-ink-3 hover:text-accent"><IconArrowLeft size={15} />返回图谱</Link>
      <header className="border-b border-line pb-6">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-accent">新闻图谱 / 实体详情</p>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <h1 className="editorial-headline text-[28px] leading-tight text-ink sm:text-[32px]">{data.entity.name}</h1>
          <span className="border border-line px-2 py-1 text-[10.5px] text-ink-4">{TYPE_LABELS[data.entity.type] ?? data.entity.type}</span>
        </div>
        {data.entity.description && <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-3">{data.entity.description}</p>}
        <p className="mt-2 text-[12px] text-ink-4">别名：{data.entity.aliases.join("、") || "暂无"}</p>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-3">
          <span><span className="mono mr-1 text-ink">{data.entity.mentionCount}</span>条精选提及</span>
          <span><span className="mono mr-1 text-ink">{data.relations.length}</span>个关联实体</span>
          <span>最近出现于 {relativeTime(data.entity.latestAt)}</span>
        </div>
      </header>

      <section className="mt-7" aria-labelledby="entity-relations">
        <div className="flex items-baseline justify-between border-b border-line pb-2">
          <h2 id="entity-relations" className="text-[15px] font-semibold text-ink">关联实体</h2>
          <span className="text-[11.5px] text-ink-4">关系均由共同报道支撑</span>
        </div>
        {data.relations.length === 0 ? (
          <div className="mt-3 border border-line"><EmptyState title="暂时没有共同报道关系">新精选报道同时提及其他主体后，会在图谱中建立关系。</EmptyState></div>
        ) : (
          <ul className="mt-1 divide-y divide-line">
            {data.relations.map((relation) => (
              <li key={relation.entity.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: relation.entity.type === "product" ? "#3b82f6" : relation.entity.type === "technology" ? "#8b5cf6" : relation.entity.type === "person" ? "#f59e0b" : relation.entity.type === "event" ? "#ec4899" : "#1a1a1a" }} />
                  <Link to={`/graph/${encodeURIComponent(relation.entity.id)}`} className="truncate text-[13px] font-medium text-ink hover:text-accent">{relation.entity.name}</Link>
                  <span className="border border-line px-1.5 py-0.5 text-[9.5px] text-ink-4">{TYPE_LABELS[relation.entity.type] ?? relation.entity.type}</span>
                </div>
                {relation.sourceArticle ? (
                  <Link to={`/items/${encodeURIComponent(relation.sourceArticle.id)}`} className="truncate text-[11.5px] text-ink-3 hover:text-accent">共同报道：{relation.sourceArticle.title}</Link>
                ) : <span className="text-[11.5px] text-ink-4">共同出现在同一篇报道中</span>}
                <span className="text-[11px] text-ink-4 sm:text-right"><span className="mono text-ink-2">{relation.evidenceCount}</span> 篇 · {relativeTime(relation.latestAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-labelledby="graph-evidence">
        <div className="flex items-baseline justify-between border-b border-line pb-2">
          <h2 id="graph-evidence" className="text-[15px] font-semibold text-ink">关联报道</h2>
          <span className="text-[11.5px] text-ink-4">最近 {data.evidence.length} 篇精选</span>
        </div>
        {data.evidence.length === 0 ? (
          <div className="mt-3 border border-line"><EmptyState title="暂无公开精选报道" /></div>
        ) : (
          <ol className="divide-y divide-line">
            {data.evidence.map((item) => (
              <li key={item.articleId} className="py-4">
                <div className="flex items-start justify-between gap-3">
                  <Link to={item.storyPublicId ? `/story/${item.storyPublicId}` : `/items/${encodeURIComponent(item.articleId)}`} className="min-w-0 text-[14px] font-semibold leading-relaxed text-ink hover:text-accent">{item.title}</Link>
                  <Link aria-label="打开报道" to={`/items/${encodeURIComponent(item.articleId)}`} className="shrink-0 text-ink-4 hover:text-accent"><IconExternal size={14} /></Link>
                </div>
                {item.summary && <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-ink-3">{item.summary}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 text-[11px] text-ink-4"><span>{item.sourceName}</span><time dateTime={item.timelineAt}>{monthDayTime(item.timelineAt)}</time></div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
