import { SITE } from "@evsir/industry/site";
import { useCallback, useState } from "react";
import { Form, Link, useNavigate, useSearchParams } from "react-router";
import type { Route } from "./+types/graph-threads";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import GraphView from "../../features/graph/GraphView";
import type { GraphData, GraphNode } from "../../features/graph/GraphView";
import { bj, num } from "../../features/admin/format";
import { AdminPage, Badge, Button, ButtonLink, Card, DataTable, Empty, Input, ReasonDialog, Stat, Time } from "../../features/admin/ui";

interface Data {
  generatedAt: string;
  stats: { entityCount: number; publicEntityCount: number; publicRelationCount: number; graphBacklogCount: number; threadCount: number };
  entities: GraphEntitySummary[];
  entity: EntityGraph | null;
  network: { entities: GraphEntitySummary[]; relations: Array<{ source: string; target: string; relationType: string; confidence: number; evidenceCount: number; latestAt: string }> };
  threads: ThreadSummary[];
  thread: ThreadDetail | null;
}

interface GraphEntitySummary { id: string; name: string; type: string; description: string | null; aliases: string[]; mentionCount: number; latestAt: string }
interface GraphRelation { entity: GraphEntitySummary; kind: "co_mentioned"; confidence: number; evidenceCount: number; latestAt: string; sourceArticle: { id: string; title: string } | null }
interface GraphEvidence { articleId: string; title: string; summary: string | null; sourceName: string; timelineAt: string; storyPublicId: string | null }
interface EntityGraph { entity: GraphEntitySummary; relations: GraphRelation[]; evidence: GraphEvidence[] }
interface ThreadSummary { slug: string; name: string; group: "company" | "field" | "genre"; description: string; itemCount: number; latestAt: string | null; preview: Array<{ articleId: string; title: string; sourceName: string; publishedAt: string }> }
interface ThreadDetail { thread: ThreadSummary; signals: Array<{ id: string; title: string; summary: string | null; score: number | null; timelineAt: string; category: string | null; tags: string[]; media?: Array<{ url: string; srcSet?: string }>; source: { name: string }; story: { publicId: string; title: string } | null }> }

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  return adminGet<Data>(request, `/api/admin/graph-threads${url.search}`);
}

export const meta: Route.MetaFunction = () => [{ title: `图谱 / 脉络 · ${SITE.name} 后台` }];

export default function GraphThreadsAdmin({ loaderData: d }: Route.ComponentProps) {
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const { run, pending } = useAdminAction();
  const view = sp.get("view") === "threads" ? "threads" : "graph";
  const [reindexOpen, setReindexOpen] = useState(false);
  const [rebuildOpen, setRebuildOpen] = useState(false);
  const hrefFor = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return `?${next}`;
  };
  const graphData: GraphData = {
    nodes: d.network.entities.map((entity) => ({ id: entity.id, name: entity.name, type: entity.type, description: entity.description ?? undefined })),
    links: d.network.relations.map((relation) => ({ source: relation.source, target: relation.target, relationType: relation.relationType, confidence: relation.confidence })),
  };
  const onGraphNodeClick = useCallback((node: GraphNode) => navigate(hrefFor({ view: "graph", entity: node.id, thread: null })), [navigate, sp]);

  return (
    <AdminPage
      title="图谱 / 脉络"
      subtitle="检查汽车主体及其报道证据，浏览主题脉络与事件进展。图谱和脉络由 EVSir 内容发布与事件归组链路维护。"
      actions={<><ButtonLink to="/admin/entities">实体管理</ButtonLink><Button onClick={() => setRebuildOpen(true)}>重建图谱 / 脉络</Button><Button disabled={!d.stats.graphBacklogCount} onClick={() => setReindexOpen(true)}>补建待索引</Button></>}
    >
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-5">
        <Stat label="主体词典" value={num(d.stats.entityCount)} />
        <Stat label="有公开精选的主体" value={num(d.stats.publicEntityCount)} />
        <Stat label="共同报道关系" value={num(d.stats.publicRelationCount)} />
        <Stat label="待补图谱索引" value={num(d.stats.graphBacklogCount)} tone={d.stats.graphBacklogCount ? "warn" : "ok"} />
        <Stat label="活跃主题脉络" value={num(d.stats.threadCount)} />
      </div>

      <Card pad={false}>
        <nav aria-label="图谱与脉络" className="flex border-b border-line px-4">
          {([ ["graph", "图谱"], ["threads", "脉络"] ] as const).map(([key, label]) => (
            <Link key={key} to={hrefFor({ view: key, entity: null, thread: null, q: null })} className={`-mb-px border-b-2 px-3 py-3 text-[13px] ${view === key ? "border-accent font-medium text-ink" : "border-transparent text-ink-3 hover:text-ink"}`}>
              {label}
            </Link>
          ))}
          <span className="ml-auto self-center text-[11.5px] text-ink-4">统计于 {bj(d.generatedAt)}</span>
        </nav>

        {view === "graph" && <section className="border-b border-line p-3 sm:p-4">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <div><h2 className="text-[14px] font-semibold text-ink">实体关系网络</h2><p className="mt-0.5 text-[11px] text-ink-4">节点与连线按已发布精选证据显示，点击节点可在下方管理证据。</p></div>
            <span className="text-[11px] text-ink-4">{num(d.network.entities.length)} 个节点 · {num(d.network.relations.length)} 条关系</span>
          </div>
          {d.network.entities.length ? <GraphView data={graphData} height={520} onNodeClick={onGraphNodeClick} /> : <Empty>暂无可视化关系。补建精选内容的图谱索引后会出现关系网。</Empty>}
        </section>}

        {view === "graph" ? (
          <div className="grid min-h-[560px] xl:grid-cols-[320px_minmax(0,1fr)]">
            <section className="border-b border-line xl:border-b-0 xl:border-r">
              <div className="border-b border-line p-3">
                <Form method="get" className="flex gap-2" preventScrollReset>
                  <input type="hidden" name="view" value="graph" />
                  <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder="搜索主体或别名" aria-label="搜索图谱主体" />
                  <Button type="submit">查找</Button>
                </Form>
                <div className="mt-2 text-[11.5px] text-ink-4">公开证据主体 {num(d.entities.length)} 个</div>
              </div>
              <div className="max-h-[640px] overflow-y-auto">
                {d.entities.length ? d.entities.map((entity) => (
                  <Link key={entity.id} to={hrefFor({ view: "graph", entity: entity.id, thread: null })} className={`block border-b border-line/70 px-4 py-3 transition-colors hover:bg-bg-sunk/60 ${d.entity?.entity.id === entity.id ? "bg-accent-softer" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-medium text-ink">{entity.name}</div>
                        <div className="mt-0.5 truncate font-mono text-[10.5px] text-ink-4">{entity.id}</div>
                      </div>
                      <Badge>{entity.type}</Badge>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11.5px] text-ink-4">
                      <span><span className="num text-ink-2">{num(entity.mentionCount)}</span> 篇精选提及</span>
                      <Time at={entity.latestAt} />
                    </div>
                  </Link>
                )) : <Empty>没有匹配的图谱主体</Empty>}
              </div>
            </section>

            <section className="min-w-0 p-4 sm:p-5">
              {d.entity ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-[19px] font-semibold text-ink">{d.entity.entity.name}</h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-ink-4"><span className="font-mono">{d.entity.entity.id}</span><Badge>{d.entity.entity.type}</Badge><span>别名：{d.entity.entity.aliases.join("、") || "—"}</span></div>
                      {d.entity.entity.description && <p className="mt-2 max-w-xl text-[12.5px] leading-relaxed text-ink-3">{d.entity.entity.description}</p>}
                    </div>
                    <div className="text-right text-[12px] text-ink-3"><div className="num text-[21px] font-semibold text-ink">{num(d.entity.entity.mentionCount)}</div><div>公开精选提及 · 最近 {bj(d.entity.entity.latestAt)}</div></div>
                  </div>
                  <div className="grid gap-5 2xl:grid-cols-2">
                    <Card title={`共同报道关系 · ${d.entity.relations.length}`} pad={false}>
                      <DataTable
                        rows={d.entity.relations}
                        rowKey={(row) => row.entity.id}
                        empty="当前没有共同报道关系证据"
                        columns={[
                          { key: "entity", label: "关联主体", render: (row) => <div><Link className="font-medium text-ink hover:text-accent" to={hrefFor({ view: "graph", entity: row.entity.id })}>{row.entity.name}</Link><span className="mt-0.5 block text-[10.5px] text-ink-4">共同出现在同一篇报道 · 置信度 {Math.round(row.confidence * 100)}%</span>{row.sourceArticle && <Link to={`/admin/articles/${encodeURIComponent(row.sourceArticle.id)}`} className="mt-1 block max-w-[280px] truncate text-[11px] text-accent">证据：{row.sourceArticle.title}</Link>}</div> },
                          { key: "evidence", label: "证据文章", align: "right", render: (row) => num(row.evidenceCount) },
                          { key: "latest", label: "最近出现", render: (row) => <Time at={row.latestAt} /> },
                        ]}
                      />
                    </Card>
                    <Card title={`公开精选证据 · ${d.entity.evidence.length}`} pad={false}>
                      {d.entity.evidence.length ? <ul className="divide-y divide-line/70">
                        {d.entity.evidence.map((item) => <li key={item.articleId} className="px-4 py-3">
                          <Link to={`/admin/articles/${encodeURIComponent(item.articleId)}`} className="line-clamp-2 text-[13px] font-medium text-ink hover:text-accent">{item.title}</Link>
                          {item.summary && <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-ink-3">{item.summary}</p>}
                          <div className="mt-1 flex flex-wrap gap-x-3 text-[11.5px] text-ink-4"><Time at={item.timelineAt} /><span className="font-mono">{item.articleId}</span>{item.storyPublicId && <Link className="text-accent" to={`/story/${item.storyPublicId}`}>所属事件</Link>}</div>
                        </li>)}
                      </ul> : <Empty>没有可见证据</Empty>}
                    </Card>
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-ink-4">关系仅表示两个主体共同出现在同一篇公开精选报道中。更正文章主体请进入内容详情的“人工修正”；图谱证据随 publication 更新。</p>
                </div>
              ) : (
                <div className="flex min-h-[420px] items-center justify-center text-[13px] text-ink-4">选择一个主体查看关系和证据</div>
              )}
            </section>
          </div>
        ) : (
          <div className="grid min-h-[560px] xl:grid-cols-[320px_minmax(0,1fr)]">
            <section className="border-b border-line xl:border-b-0 xl:border-r">
              <div className="border-b border-line px-4 py-3 text-[12px] text-ink-4">有两条以上公开精选信号的实体脉络 · {d.threads.length} 个</div>
              <div className="max-h-[640px] overflow-y-auto">
                {d.threads.length ? d.threads.map((thread) => (
                  <Link key={thread.slug} to={hrefFor({ view: "threads", thread: thread.slug, entity: null })} className={`block border-b border-line/70 px-4 py-3 transition-colors hover:bg-bg-sunk/60 ${d.thread?.thread.slug === thread.slug ? "bg-accent-softer" : ""}`}>
                    <div className="flex items-start justify-between gap-3"><span className="text-[13px] font-medium text-ink">{thread.name}</span><Badge tone="accent">{num(thread.itemCount)} 条</Badge></div>
                    <div className="mt-1 text-[11.5px] text-ink-4">{thread.group} · 最近 {thread.latestAt ? bj(thread.latestAt) : "—"}</div>
                    {thread.preview.slice(0, 2).map((preview) => <div key={preview.articleId} className="mt-1 truncate text-[10.5px] text-ink-4">{preview.sourceName} · {preview.title}</div>)}
                  </Link>
                )) : <Empty>最近没有可串联的主题动态</Empty>}
              </div>
            </section>
            <section className="min-w-0 p-4 sm:p-5">
              {d.thread ? (
                <div>
                  <div className="mb-4 border-b border-line pb-4">
                    <div className="flex flex-wrap items-center gap-2"><h2 className="text-[19px] font-semibold text-ink">{d.thread.thread.name}</h2><Badge>{d.thread.thread.group}</Badge><Badge tone="accent">{num(d.thread.thread.itemCount)} 条精选</Badge></div>
                    <p className="mt-2 text-[13px] leading-relaxed text-ink-3">{d.thread.thread.description}</p>
                    <div className="mt-2 text-[11.5px] text-ink-4">实体 ID {d.thread.thread.slug} · 最近更新 {d.thread.thread.latestAt ? bj(d.thread.thread.latestAt) : "—"}</div>
                    <Link to={`/admin/entities?q=${encodeURIComponent(d.thread.thread.slug)}`} className="mt-2 inline-flex text-[11.5px] font-medium text-accent hover:underline">管理实体节点 →</Link>
                  </div>
                  <Card title={`精选信号时间线 · ${d.thread.signals.length}`} pad={false}>
                    {d.thread.signals.length ? <ol className="divide-y divide-line/70">
                      {d.thread.signals.map((signal, index) => <li key={signal.id} className="flex gap-3 px-4 py-3">
                        <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${index === 0 ? "bg-ink text-bg" : "bg-bg-sunk text-ink-3"}`}>{index + 1}</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-start justify-between gap-2"><Link to={`/admin/articles/${encodeURIComponent(signal.id)}`} className="font-medium text-ink hover:text-accent">{signal.title}</Link><Time at={signal.timelineAt} /></div>
                          {signal.summary && <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">{signal.summary}</p>}
                          <div className="mt-1 flex flex-wrap gap-x-3 text-[11.5px] text-ink-4"><span>{signal.source.name}</span><span>{signal.score === null ? "暂无评分" : `精选分 ${signal.score}`}</span>{signal.story && <Link className="text-accent" to={`/story/${signal.story.publicId}`}>所属事件</Link>}</div>
                        </div>
                        {signal.media?.[0] && <img src={signal.media[0].url} alt="" loading="lazy" className="size-12 shrink-0 object-cover ring-1 ring-line-soft" />}
                      </li>)}
                    </ol> : <Empty>当前主题没有可见进展</Empty>}
                  </Card>
                  <p className="mt-3 text-[11.5px] leading-relaxed text-ink-4">脉络按实体提及串联已发布精选信号，并沿用 EVSir 故事归并结果。关系图谱与脉络均从同一组 publication/实体证据读取。</p>
                </div>
              ) : (
                <div className="flex min-h-[420px] items-center justify-center text-[13px] text-ink-4">选择一个主题查看时间线和关联内容</div>
              )}
            </section>
          </div>
        )}
      </Card>

      <ReasonDialog
        open={reindexOpen}
        title="补建待索引的图谱证据"
        description="仅处理尚未建立图谱索引的 publication，最多处理 200 篇；不会重新采集或调用模型。"
        confirmLabel="开始补建"
        busy={pending === "graph-index"}
        onClose={() => setReindexOpen(false)}
        onSubmit={async (reason) => (await run("POST", "/api/admin/graph-threads/reindex", { limit: 200, reason }, { label: "graph-index", success: "图谱索引补建完成" })) !== null}
      />
      <ReasonDialog
        open={rebuildOpen}
        title="重建图谱与脉络证据"
        description="重新读取最近 500 篇公开精选候选的 EVSir 实体标签，更新共同报道边；脉络会从同一 publication 与实体提及实时派生。不会重新采集或调用模型。"
        confirmLabel="开始重建"
        busy={pending === "graph-rebuild"}
        onClose={() => setRebuildOpen(false)}
        onSubmit={async (reason) => (await run("POST", "/api/admin/graph-threads/rebuild", { limit: 500, reason }, { label: "graph-rebuild", success: "图谱与脉络证据已重建" })) !== null}
      />
    </AdminPage>
  );
}
