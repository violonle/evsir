import { Link, useLoaderData } from "react-router";
import type { GraphEntity } from "@evsir/contracts/intelligence";
import { apiGet } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import type { Route } from "./+types/topics";
import { IntelligenceTabs } from "../features/intelligence/IntelligenceTabs";
import { loadPremiumAccess } from "../lib/membership.server";
import { PremiumAccessWall } from "../features/membership/PremiumAccessWall";

interface TopicSummary {
  slug: string;
  name: string;
  group: "company" | "field" | "genre";
  entityId: string | null;
  definition: string;
  total: number;
  recent: number;
  indexable: boolean;
  latestAt: string | null;
}

interface EventElement {
  id: string;
  name: string;
  group: string;
  description: string;
  count: number;
  latestAt: string | null;
  entityId: string | null;
  topicSlugs: string[];
  topicNames: string[];
}

function entityGroup(type: string): string {
  if (type === "technology") return "技术";
  if (type === "event") return "事件";
  if (type === "person") return "人物";
  if (type === "product") return "产品";
  return "产业主体";
}

function topicGroup(group: TopicSummary["group"]): string {
  if (group === "field") return "技术方向";
  if (group === "genre") return "内容主题";
  return "产业主体";
}

function later(left: string | null, right: string | null): string | null {
  if (!left) return right;
  if (!right) return left;
  return left > right ? left : right;
}

function mergeEventElements(topics: TopicSummary[], entities: GraphEntity[]): EventElement[] {
  const entityById = new Map(entities.map((entity) => [entity.id, entity]));
  const topicsByEntity = new Map<string, TopicSummary[]>();
  const unlinkedTopics: TopicSummary[] = [];

  for (const topic of topics) {
    if (topic.total === 0) continue;
    if (topic.entityId && entityById.has(topic.entityId)) {
      const linked = topicsByEntity.get(topic.entityId) ?? [];
      linked.push(topic);
      topicsByEntity.set(topic.entityId, linked);
    } else {
      unlinkedTopics.push(topic);
    }
  }

  const events: EventElement[] = entities.map((entity) => {
    const linkedTopics = topicsByEntity.get(entity.id) ?? [];
    return {
      id: `entity:${entity.id}`,
      name: entity.name,
      group: entityGroup(entity.type),
      description: entity.description || linkedTopics.map((topic) => topic.definition).join("；") || `关联 ${entity.mentionCount} 篇精选报道。`,
      count: Math.max(entity.mentionCount, ...linkedTopics.map((topic) => topic.total)),
      latestAt: linkedTopics.reduce<string | null>((latest, topic) => later(latest, topic.latestAt), entity.latestAt),
      entityId: entity.id,
      topicSlugs: linkedTopics.map((topic) => topic.slug),
      topicNames: linkedTopics.map((topic) => topic.name),
    };
  });

  events.push(...unlinkedTopics.map((topic) => ({
    id: `topic:${topic.slug}`,
    name: topic.name,
    group: topicGroup(topic.group),
    description: topic.definition,
    count: topic.total,
    latestAt: topic.latestAt,
    entityId: null,
    topicSlugs: [topic.slug],
    topicNames: [],
  })));

  return events.sort((left, right) => (right.latestAt ?? "").localeCompare(left.latestAt ?? "") || right.count - left.count || left.name.localeCompare(right.name, "zh-CN"));
}

export async function loader({ request }: Route.LoaderArgs) {
  const access = await loadPremiumAccess(request);
  if (!access.allowed) return { gated: true as const, access };
  const headers = { cookie: request.headers.get("cookie") ?? "" };
  const [topicData, entityData] = await Promise.all([
    apiGet<{ topics: TopicSummary[] }>("/api/site/topics", { signal: request.signal, headers }),
    apiGet<{ entities: GraphEntity[] }>("/api/site/graph/entities?limit=100", { signal: request.signal, headers }),
  ]);
  return { gated: false as const, access, events: mergeEventElements(topicData.topics, entityData.entities) };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return pageMeta({ title: "实体索引", description: "将图谱实体与关联主题放在同一索引中，追踪精选报道。", path: "/topics", image: "/og/pages/topics.png", noindex: loaderData?.gated });
}

export function headers() {
  return { "Cache-Control": "private, no-store" };
}

export default function TopicsPage() {
  const result = useLoaderData<typeof loader>();
  if (result.gated) return <PremiumAccessWall access={result.access} title="实体索引" description="在同一索引中查看图谱实体与关联主题。" returnTo="/topics" />;
  const { events } = result;

  return (
    <div className="pb-10">
      <IntelligenceTabs active="entities" />
      <section className="mt-5" aria-label="实体索引">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-ink">实体</h2>
          <span className="mono text-[11px] text-ink-4">{events.length}</span>
        </div>
        {events.length === 0 ? (
          <div className="border border-line bg-surface px-5 py-12 text-center text-[13px] text-ink-3">精选报道积累后，主体关系与主题索引会在这里汇合。</div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((event) => {
              const detail = event.entityId ? `/graph/${encodeURIComponent(event.entityId)}` : `/topics/${encodeURIComponent(event.topicSlugs[0]!)}`;
              return (
                <li key={event.id} className="card card-hover flex h-full flex-col px-5 py-[18px]">
                  <div className="flex items-start justify-between gap-3">
                    <Link to={detail} className="min-w-0 truncate text-[15px] font-bold text-ink hover:text-accent">{event.name}</Link>
                    <span className="shrink-0 border border-line px-1.5 py-0.5 text-[10px] text-ink-4">{event.group}</span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 flex-1 text-[12.5px] leading-[1.7] text-ink-3">{event.description}</p>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="mono text-[11.5px] text-accent">{event.count} 条精选</span>
                    <Link to={detail} className="whitespace-nowrap text-[11.5px] font-medium text-accent hover:underline">查看实体 →</Link>
                  </div>
                  {event.entityId && event.topicSlugs.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-line-soft pt-2">
                      <span className="text-[10.5px] text-ink-4">关联线索</span>
                      {event.topicSlugs.map((slug, index) => <Link key={slug} to={`/topics/${encodeURIComponent(slug)}`} className="text-[10.5px] text-ink-4 hover:text-accent">{event.topicNames[index]}</Link>)}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
