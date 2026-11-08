import { useCallback, useState } from "react";
import { Link, useLoaderData, useNavigate, useSearchParams } from "react-router";
import type { GraphNetwork } from "@evsir/contracts/intelligence";
import { CATEGORY_KEYS, CATEGORY_LABELS, isCategoryKey } from "@evsir/contracts/taxonomy";
import type { Route } from "./+types/graph";
import { apiGet, queryString } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { loadPremiumAccess } from "../lib/membership.server";
import { PremiumAccessDialog } from "../features/membership/PremiumAccessDialog";
import { IntelligenceTabs } from "../features/intelligence/IntelligenceTabs";
import { EmptyState } from "../components/ui/Page";
import GraphView, { GraphLegend } from "../features/graph/GraphView";
import type { GraphData, GraphNode } from "../features/graph/GraphView";

const ENTITY_TYPES = ["all", "company", "product", "technology", "person", "event"] as const;

export async function loader({ request }: Route.LoaderArgs) {
  const access = await loadPremiumAccess(request);
  const url = new URL(request.url);
  const rawCategory = url.searchParams.get("category");
  const rawType = url.searchParams.get("type") ?? "all";
  const category = rawCategory && isCategoryKey(rawCategory) ? rawCategory : "all";
  const type = (ENTITY_TYPES as readonly string[]).includes(rawType) ? rawType : "all";
  const network = await apiGet<GraphNetwork>(`/api/site/graph/network${queryString({
    category: category === "all" ? null : category,
    type: type === "all" ? null : type,
    limit: "all",
  })}`, { signal: request.signal, headers: { cookie: request.headers.get("cookie") ?? "" } });
  return { access, ...network, category, type };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return pageMeta({ title: "新闻图谱", description: "可视化汽车与科技新闻中的实体关系，发现产业关联。", path: "/graph" });
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export default function GraphPage() {
  const result = useLoaderData<typeof loader>();
  const { entities, relations, category, type } = result;
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [target, setTarget] = useState<string | null>(null);
  const data: GraphData = {
    nodes: entities.map((entity) => ({ id: entity.id, name: entity.name, type: entity.type, description: entity.description ?? undefined })),
    links: relations.map((relation) => ({ source: relation.source, target: relation.target, relationType: relation.relationType, confidence: relation.confidence })),
  };
  const getHref = useCallback((patch: { category?: string; type?: string }) => {
    const params = new URLSearchParams(searchParams.toString());
    const nextCategory = patch.category ?? category;
    const nextType = patch.type ?? type;
    if (nextCategory === "all") params.delete("category"); else params.set("category", nextCategory);
    if (nextType === "all") params.delete("type"); else params.set("type", nextType);
    const query = params.toString();
    return query ? `/graph?${query}` : "/graph";
  }, [searchParams, category, type]);
  const handleNodeClick = useCallback((node: GraphNode) => {
    const path = `/graph/${encodeURIComponent(node.id)}`;
    if (result.access.allowed) navigate(path); else setTarget(path);
  }, [navigate, result.access.allowed]);

  return (
    <div className="graph-page pb-10">
      <PremiumAccessDialog open={target !== null} onClose={() => setTarget(null)} title="图谱实体详情" description="查看关联实体、共同报道证据与精选文章。" returnTo={target ?? "/graph"} access={result.access} />
      <IntelligenceTabs active="graph" />

      <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
        {(["all", ...CATEGORY_KEYS] as const).map((key) => {
          const label = key === "all" ? "全部" : CATEGORY_LABELS[key];
          return <Link key={key} to={getHref({ category: key })} className={`shrink-0 rounded-control border px-3 py-1.5 text-[12px] font-medium transition ${category === key ? "border-accent bg-accent-soft text-ink" : "border-line bg-surface text-ink-3 hover:border-line-strong hover:text-ink"}`}>{label}</Link>;
        })}
      </div>

      <GraphLegend activeType={type} getHref={(nextType) => getHref({ type: nextType })} />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-ink-4">
        <span>节点数：{entities.length} <span className="mx-1.5 text-line-strong">|</span> 关系数：{relations.length}</span>
        <span>拖动节点调整位置 · 滚轮缩放 · 点击节点查看实体与证据</span>
      </div>

      <div className="mt-4 overflow-hidden rounded-panel bg-bg-sunk">
        {entities.length === 0 ? (
          <div className="bg-surface"><EmptyState title="图谱正在等待精选动态">实体和同篇关系会从已发布精选信号自动索引；后台也可按需重建索引。</EmptyState></div>
        ) : (
          <GraphView data={data} activeType={type} onNodeClick={handleNodeClick} height={620} />
        )}
      </div>
    </div>
  );
}
