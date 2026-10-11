import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import GraphView, { GraphLegend, TYPE_NAMES } from "../components/GraphView";
import { B_CATEGORIES, THREADS, THREAD_GROUP_LABEL } from "../data/mock";

/* 图谱 / 脉络：完整移植 C 端实现（d3 力导图 + 设定）
   脉络节点带跳转链接，跳到源新闻 */

const NODES = [
  { id: "byd", name: "比亚迪", type: "company" },
  { id: "han-ev", name: "大汉EV", type: "product" },
  { id: "blade2", name: "第二代刀片电池", type: "technology" },
  { id: "findreams", name: "弗迪电池", type: "company" },
  { id: "catl", name: "宁德时代", type: "company" },
  { id: "xiaoyao", name: "骁遥电池", type: "technology" },
  { id: "eu-case", name: "欧盟反补贴调查", type: "event" },
  { id: "tesla", name: "特斯拉", type: "company" },
  { id: "xp", name: "小鹏", type: "company" },
  { id: "turing", name: "图灵AI芯片", type: "technology" },
  { id: "musk", name: "马斯克", type: "person" },
];
const LINKS = [
  { source: "byd", target: "han-ev", confidence: 0.95 },
  { source: "byd", target: "blade2", confidence: 0.9 },
  { source: "byd", target: "findreams", confidence: 0.85 },
  { source: "catl", target: "xiaoyao", confidence: 0.95 },
  { source: "eu-case", target: "byd", confidence: 0.8 },
  { source: "eu-case", target: "tesla", confidence: 0.7 },
  { source: "xp", target: "turing", confidence: 0.9 },
  { source: "han-ev", target: "blade2", confidence: 0.85 },
  { source: "byd", target: "catl", confidence: 0.6 },
  { source: "musk", target: "tesla", confidence: 0.95 },
];

const ENTITY_TYPES = ["all", "company", "product", "technology", "person", "event"] as const;

function GraphPanel() {
  const [category, setCategory] = useState("all");
  const [type, setType] = useState<string>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [nodes, setNodes] = useState(NODES);
  const [links, setLinks] = useState(LINKS);
  const [gated, setGated] = useState(false);
  useEffect(() => {
    api.graph().then((d) => {
      if (d && d.entities.length) {
        setNodes(d.entities.map((e) => ({ id: e.id, name: e.name, type: e.type })));
        setLinks(d.relations.map((r) => ({ source: r.source, target: r.target, confidence: r.confidence })));
      } else {
        // null = 402 需要登录 / 暂无数据，保留 mock 演示
        setGated(true);
      }
    });
  }, []);
  const sel = nodes.find((n) => n.id === selected);
  const graphData = useMemo(() => ({ nodes, links }), [nodes, links]);
  const handleNodeClick = useCallback((n: { id: string }) => setSelected(n.id), []);

  return (
    <div className="pb-10">
      <div className="flex gap-2 overflow-x-auto pb-1 mt-1">
        {[{ key: "all", label: "全部" }, ...B_CATEGORIES].map((c) => (
          <button key={c.key} onClick={() => setCategory(c.key)}
            className={`shrink-0 border px-3 py-1.5 text-[12px] font-medium transition rounded-full ${category === c.key ? "border-accent bg-accent-soft text-ink" : "border-line bg-surface text-ink-3 hover:border-line-strong hover:text-ink"}`}>
            {c.label}
          </button>
        ))}
      </div>
      <GraphLegend activeType={type} onSelect={setType} />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-ink-4">
        <span>节点数：{nodes.length} <span className="mx-1.5 text-line-strong">|</span> 关系数：{links.length}</span>
        <span>拖动节点调整位置 · 滚轮缩放 · 点击节点查看实体与证据</span>
      </div>
      <div className="mt-4 overflow-hidden border border-line bg-bg-sunk">
        {gated && <p className="text-[11.5px] text-ink-4 mb-2">演示数据 · 登录高级会员后显示实时图谱</p>}
        <GraphView
          data={graphData}
          activeType={type}
          onNodeClick={handleNodeClick}
          height={620}
        />
      </div>
      {sel && (
        <div className="card p-5 mt-4 animate-fade-up">
          <div className="flex items-center gap-2">
            <span className="badge bg-bg-sunk text-ink-3">{TYPE_NAMES[sel.type]}</span>
            <h3 className="font-bold text-[16px]">{sel.name}</h3>
            <button onClick={() => setSelected(null)} className="ml-auto text-ink-4 hover:text-ink">✕</button>
          </div>
          <p className="text-[13px] text-ink-3 mt-2">该实体的关联情报与共同报道证据将在 API 对接后展示。</p>
        </div>
      )}
    </div>
  );
}

function ThreadsPanel() {
  const [open, setOpen] = useState<string | null>(THREADS[0].slug);
  const [threads, setThreads] = useState(THREADS);
  const [details, setDetails] = useState<Record<string, { title: string; summary: string | null; source: string; date: string; url: string | null }[]>>({});
  const [loadingSlug, setLoadingSlug] = useState<string | null>(null);
  useEffect(() => {
    api.threads().then((d) => {
      if (d && d.threads.length) {
        setThreads(d.threads.map((t) => ({
          slug: t.slug, name: t.name, group: t.group,
          description: t.description ?? "", itemCount: t.itemCount, nodes: [],
        })));
      }
    });
  }, []);

  const toggle = (slug: string) => {
    const next = open === slug ? null : slug;
    setOpen(next);
    // 展开时若无节点数据，拉取详情
    if (next && !details[slug]) {
      const th = threads.find((t) => t.slug === slug);
      if (th && th.nodes.length === 0) {
        setLoadingSlug(slug);
        api.threadDetail(slug).then((d) => {
          setLoadingSlug(null);
          if (d) {
            setDetails((prev) => ({
              ...prev,
              [slug]: d.signals.map((s) => ({
                title: s.title,
                summary: s.summary,
                source: s.source.name,
                date: s.timelineAt.slice(0, 10),
                url: s.url ?? null,
              })),
            }));
          }
        });
      }
    }
  };
  return (
    <div className="pb-10">
      <p className="text-[12.5px] text-ink-4 mb-4">围绕企业、产品与技术，按时间追踪已发布精选信号 · 每个节点均可跳转源新闻</p>
      <div className="divide-y divide-line border-y border-line">
        {threads.map((th) => {
          const isOpen = open === th.slug;
          type NodeItem = { title: string; summary: string | null; source: string; date: string; url?: string | null; sourceUrl?: string };
          const nodes: NodeItem[] = th.nodes.length > 0 ? th.nodes : (details[th.slug] ?? []);
          return (
            <div key={th.slug} className="py-5">
              <button onClick={() => toggle(th.slug)} className="w-full text-left group">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[17px] font-semibold text-ink group-hover:text-accent">{th.name}</h2>
                      <span className="border border-line px-1.5 py-0.5 text-[10px] text-ink-4">{THREAD_GROUP_LABEL[th.group]}</span>
                    </div>
                    <p className="mt-1 text-[12px] text-ink-3">{th.description}</p>
                  </div>
                  <span className="shrink-0 bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent">{th.itemCount} 篇</span>
                </div>
              </button>
              {isOpen && (
                loadingSlug === th.slug ? (
                  <p className="mt-4 text-[12.5px] text-ink-4">加载脉络节点…</p>
                ) : nodes.length > 0 ? (
                <ol className="mt-4 animate-fade-up">
                  {nodes.map((n, i) => (
                    <li key={n.title} className="relative grid grid-cols-[78px_16px_minmax(0,1fr)] gap-x-2 border-b border-line-soft py-4 last:border-b-0">
                      <time className="num pt-0.5 text-[11px] text-ink-4">{n.date.slice(5)}</time>
                      <span aria-hidden="true" className="relative flex justify-center">
                        <span className="absolute bottom-[-17px] top-2 w-px bg-line-strong" />
                        <span className={`relative mt-1 size-2 ${i === 0 ? "bg-accent" : "bg-line-strong"}`} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[10.5px] text-ink-4">{n.source}</div>
                        {/* 节点跳转到源新闻 */}
                        {(n.url ?? n.sourceUrl) ? (
                          <a href={(n.url ?? n.sourceUrl) as string} target="_blank" rel="noopener noreferrer"
                            className="mt-1 block text-[14px] font-semibold text-ink hover:text-accent">
                            {n.title} <span className="text-[11px] font-normal text-ink-4">↗ 源新闻</span>
                          </a>
                        ) : (
                          <div className="mt-1 block text-[14px] font-semibold text-ink">{n.title}</div>
                        )}
                        {n.summary && <p className="mt-1 text-[12.5px] text-ink-3">{n.summary}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
                ) : (
                  <p className="mt-4 text-[12.5px] text-ink-4">暂无节点数据</p>
                )
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Graph() {
  const [tab, setTab] = useState<"graph" | "threads">("graph");
  return (
    <div>
      <div className="flex gap-2 mb-5">
        <button onClick={() => setTab("graph")} className={`cat-tab ${tab === "graph" ? "active" : ""}`}>实体图谱</button>
        <button onClick={() => setTab("threads")} className={`cat-tab ${tab === "threads" ? "active" : ""}`}>新闻脉络</button>
      </div>
      {tab === "graph" ? <GraphPanel /> : <ThreadsPanel />}
    </div>
  );
}
