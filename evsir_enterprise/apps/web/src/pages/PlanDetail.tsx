import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { api, type ApiPlanDashboard } from "../lib/api";
import { FeedCard, TrendRow } from "../components/feed";
import { THREAD_GROUP_LABEL } from "../data/mock";

/* 定制方案综合页：信息流 + 趋势 + 信号 + 脉络 + AI 分析，一网打尽 */

const CYCLE_LABEL: Record<string, string> = { realtime: "实时", daily: "每日", weekly: "每周" };

export default function PlanDetail() {
  const { id } = useParams();
  const [data, setData] = useState<ApiPlanDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [gated, setGated] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    api.planDashboard(Number(id)).then((d) => {
      if (d) setData(d);
      else setGated(true);
      setLoading(false);
    });
  }, [id]);

  if (loading) {
    return <div className="card p-10 text-center text-[13px] text-ink-4">正在聚合你关心的内容…</div>;
  }
  if (gated || !data) {
    return (
      <div className="card p-10 text-center">
        <div className="font-bold">定制方案需要高级及以上会员</div>
        <p className="text-[13px] text-ink-4 mt-2">登录后查看你的专属信息方案</p>
      </div>
    );
  }

  const { plan, feed, trends, signals, threads } = data;

  return (
    <div>
      {/* 方案头 */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.15em] text-accent mb-1.5">
            <span>✦</span> 定制方案
          </div>
          <h2 className="editorial-headline text-[26px]">{plan.title}</h2>
          <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
            {plan.keywords.map((k) => (
              <span key={k} className="badge bg-accent-soft text-accent-ink">{k}</span>
            ))}
            <span className="text-[11.5px] text-ink-4 ml-2">{CYCLE_LABEL[plan.updateCycle] ?? plan.updateCycle}更新</span>
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-8">
          {/* 信息流 */}
          <section>
            <h3 className="section-title !text-[16px] mb-3">信息流</h3>
            {feed.length === 0 ? (
              <div className="card p-8 text-center text-[13px] text-ink-4">暂无匹配关键字的新情报</div>
            ) : (
              <div className="space-y-4">
                {feed.slice(0, 10).map((it: { id: string; title: string; summary: string | null }) => (
                  <FeedCard
                    key={it.id}
                    item={{
                      id: it.id, title: it.title, summary: it.summary,
                      source: "", score: 0, reason: null,
                      publishedAt: "", categoryLabel: "定制匹配",
                    }}
                  />
                ))}
              </div>
            )}
          </section>

          {/* 脉络 */}
          <section>
            <h3 className="section-title !text-[16px] mb-3">相关脉络</h3>
            {threads.length === 0 ? (
              <div className="card p-8 text-center text-[13px] text-ink-4">暂无相关新闻脉络</div>
            ) : (
              <div className="space-y-3">
                {threads.map((th) => (
                  <div key={th.slug} className="card card-hover p-4 cursor-pointer">
                    <div className="flex items-center justify-between gap-3">
                      <div className="font-bold text-[14px] truncate">{th.name}</div>
                      <span className="badge bg-bg-sunk text-ink-3 shrink-0">{THREAD_GROUP_LABEL[th.group]}</span>
                    </div>
                    {th.description && <p className="text-[12.5px] text-ink-3 mt-1 line-clamp-1">{th.description}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-7">
          {/* 趋势 */}
          <section>
            <h3 className="section-title !text-[15px] mb-1">相关趋势</h3>
            {trends.length === 0
              ? <p className="text-[12px] text-ink-4 py-3">暂无</p>
              : <div>{trends.slice(0, 4).map((t) => <TrendRow key={t.slug} trend={t} />)}</div>}
          </section>

          {/* 信号 */}
          <section>
            <h3 className="section-title !text-[15px] mb-2">信号</h3>
            {signals.length === 0
              ? <p className="text-[12px] text-ink-4 py-2">暂无上升信号</p>
              : (
                <div className="space-y-2">
                  {signals.map((s) => (
                    <div key={s.slug} className="card !rounded-[10px] p-3">
                      <div className="text-[13px] font-medium">{s.name}</div>
                      <div className="text-[11px] text-ok-ink mt-0.5">▲ 上升 · 近7日 {s.recentCount} 条</div>
                    </div>
                  ))}
                </div>
              )}
          </section>

          {/* AI 分析 */}
          <section className="card p-5">
            <h3 className="section-title !text-[15px] mb-2">AI 分析</h3>
            <p className="text-[12.5px] leading-[1.7] text-ink-3">
              基于「{plan.keywords.join("、")}」近 7 日 {feed.length} 条情报、{trends.length} 个趋势信号生成。
            </p>
            <button className="btn-primary w-full mt-3 !text-[12.5px]">生成本期分析</button>
            <p className="text-[11px] text-ink-4 mt-2">调用 AI 分析师配额</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

