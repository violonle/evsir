import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api, type ApiEntityDetail } from "../lib/api";

/* 图谱实体详情：完整对齐 C 端 /graph/:id 逻辑与交互
   - 实体头（名称/类型/描述/别名/统计）
   - 关联实体（共同报道支撑，可跳转）
   - 关联报道（精选文章） */

const TYPE_LABELS: Record<string, string> = {
  company: "公司", product: "产品", technology: "技术", person: "人物", event: "事件",
};

const TYPE_DOT: Record<string, string> = {
  company: "var(--ink)", product: "#3b82f6", technology: "#8b5cf6",
  person: "#f59e0b", event: "#ec4899",
};

export default function EntityDetail() {
  const { id } = useParams();
  const [data, setData] = useState<ApiEntityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [gated, setGated] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    api.entityDetail(id).then((d) => {
      if (d) setData(d);
      else setGated(true);
      setLoading(false);
    });
  }, [id]);

  if (loading) {
    return <div className="card p-10 text-center text-[13px] text-ink-4">加载实体详情…</div>;
  }
  if (gated || !data) {
    return (
      <div className="card p-10 text-center">
        <div className="font-bold">图谱实体详情需要高级及以上会员</div>
        <p className="text-[13px] text-ink-4 mt-2">登录后查看关联实体、共同报道证据与精选文章</p>
      </div>
    );
  }

  const { entity, relations, evidence } = data;

  return (
    <div className="pb-10">
      <Link to="/graph" className="mb-5 mt-1 inline-flex items-center gap-1.5 text-[12.5px] text-ink-3 hover:text-accent">
        ← 返回图谱
      </Link>

      <header className="border-b border-line pb-6">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-accent">新闻图谱 / 实体详情</p>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <h1 className="editorial-headline text-[28px] leading-tight">{entity.name}</h1>
          <span className="border border-line px-2 py-1 text-[10.5px] text-ink-4">
            {TYPE_LABELS[entity.type] ?? entity.type}
          </span>
        </div>
        {entity.description && (
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-3">{entity.description}</p>
        )}
        <p className="mt-2 text-[12px] text-ink-4">别名：{entity.aliases.join("、") || "暂无"}</p>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-3">
          <span><span className="num mr-1 text-ink font-semibold">{entity.mentionCount}</span>条精选提及</span>
          <span><span className="num mr-1 text-ink font-semibold">{relations.length}</span>个关联实体</span>
        </div>
      </header>

      <section className="mt-7">
        <div className="flex items-baseline justify-between border-b border-line pb-2">
          <h2 className="text-[15px] font-semibold">关联实体</h2>
          <span className="text-[11.5px] text-ink-4">关系均由共同报道支撑</span>
        </div>
        {relations.length === 0 ? (
          <div className="card mt-3 p-8 text-center text-[13px] text-ink-4">
            暂时没有共同报道关系
          </div>
        ) : (
          <ul className="mt-1 divide-y divide-line">
            {relations.map((r) => (
              <li key={r.entity.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: TYPE_DOT[r.entity.type] ?? "var(--ink)" }} />
                  <Link to={`/graph/${encodeURIComponent(r.entity.id)}`} className="truncate text-[13px] font-medium hover:text-accent">
                    {r.entity.name}
                  </Link>
                  <span className="border border-line px-1.5 py-0.5 text-[9.5px] text-ink-4">
                    {TYPE_LABELS[r.entity.type] ?? r.entity.type}
                  </span>
                </div>
                <span className="text-[11px] text-ink-4 sm:text-right">
                  <span className="num text-ink-2">{r.evidenceCount}</span> 篇共同报道
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <div className="flex items-baseline justify-between border-b border-line pb-2">
          <h2 className="text-[15px] font-semibold">关联报道</h2>
          <span className="text-[11.5px] text-ink-4">最近 {evidence.length} 篇精选</span>
        </div>
        {evidence.length === 0 ? (
          <div className="card mt-3 p-8 text-center text-[13px] text-ink-4">暂无公开精选报道</div>
        ) : (
          <ol className="divide-y divide-line">
            {evidence.map((item) => (
              <li key={item.articleId} className="py-4">
                <div className="text-[14px] font-semibold leading-relaxed">{item.title}</div>
                {item.summary && <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-ink-3">{item.summary}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 text-[11px] text-ink-4">
                  <span>{item.sourceName}</span>
                  <time>{item.timelineAt.slice(0, 10)}</time>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
