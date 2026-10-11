import { useEffect, useState } from "react";
import { TRENDS, type Trend } from "../data/mock";
import { api, type ApiTrend } from "../lib/api";
import { Spark } from "../components/feed";
import Chart from "../components/Chart";
import { theme } from "../lib/theme";

/* 信号 / 趋势：移植 C 端 trends 页面 */

const DIR_META = {
  up: { label: "上升", cls: "bg-[var(--ok-ink)]/10 text-ok-ink" },
  down: { label: "回落", cls: "bg-bg-sunk text-ink-4" },
  flat: { label: "持平", cls: "bg-bg-sunk text-ink-4" },
  new: { label: "新出现", cls: "bg-accent-soft text-accent-ink" },
} as const;

export default function Trends() {
  const [dir, setDir] = useState<string | null>(null);
  const [trends, setTrends] = useState<(Trend | ApiTrend)[]>(TRENDS);
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  useEffect(() => {
    api.trends().then((d) => { if (d && d.length) setTrends(d); });
  }, []);
  const norm: (Trend & { dailyCounts?: { day: string; count: number }[] })[] = trends.map((t) => ("dailyCounts" in t ? { slug: t.slug, name: t.name, direction: t.direction, recentCount: t.recentCount, spark: t.dailyCounts.map((x) => x.count), dailyCounts: t.dailyCounts } : t as Trend));
  const list = norm.filter((t) => !dir || t.direction === dir);
  return (
    <div>
      <p className="text-[13px] text-ink-4 mb-5">基于近 7 日 / 前 7 日精选动态聚合的方向判断 · 与 C 端主站同一信号引擎</p>
      <div className="flex gap-2 mb-6">
        <button onClick={() => setDir(null)} className={`cat-tab ${dir === null ? "active" : ""}`}>全部</button>
        {(["up", "new", "flat", "down"] as const).map((d) => (
          <button key={d} onClick={() => setDir(d)} className={`cat-tab ${dir === d ? "active" : ""}`}>
            {DIR_META[d].label}
          </button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((t) => {
          const isOpen = openSlug === t.slug;
          return (
          <div key={t.slug} onClick={() => setOpenSlug(isOpen ? null : t.slug)} className="card card-hover p-5 cursor-pointer">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[15px] text-ink">{t.name}</h3>
              <span className={`badge ${DIR_META[t.direction].cls}`}>{DIR_META[t.direction].label}</span>
            </div>
            <div className="mt-3 flex items-end justify-between">
              <div>
                <div className="num text-[26px] font-bold text-ink">{t.recentCount}</div>
                <div className="text-[11.5px] text-ink-4">近 7 日相关动态</div>
              </div>
              <Spark values={t.spark} width={160} height={44} />
            </div>
            {isOpen && (
              <div className="mt-4 pt-4 border-t border-line-soft animate-fade-up" onClick={(e) => e.stopPropagation()}>
                <Chart
                  height={180}
                  option={{
                    tooltip: { trigger: "axis" },
                    xAxis: {
                      type: "category",
                      data: (t.dailyCounts ?? t.spark.map((_, i) => `D-${t.spark.length - 1 - i}`)).map((d: string | { day: string }) => typeof d === "string" ? d.slice(5) : d.day.slice(5)),
                    },
                    yAxis: { type: "value" },
                    series: [{
                      type: "bar",
                      data: t.spark,
                      itemStyle: { color: theme.accent, borderRadius: [4, 4, 0, 0] },
                    }],
                  }}
                />
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-[8px] bg-bg-sunk p-2.5">
                    <div className="num text-[16px] font-bold">{t.recentCount}</div>
                    <div className="text-[10.5px] text-ink-4">近7日</div>
                  </div>
                  <div className="rounded-[8px] bg-bg-sunk p-2.5">
                    <div className="num text-[16px] font-bold">{Math.max(...t.spark, 0)}</div>
                    <div className="text-[10.5px] text-ink-4">单日峰值</div>
                  </div>
                  <div className="rounded-[8px] bg-bg-sunk p-2.5">
                    <div className="text-[16px] font-bold">{DIR_META[t.direction].label}</div>
                    <div className="text-[10.5px] text-ink-4">方向</div>
                  </div>
                </div>
                <p className="mt-3 text-[12px] text-ink-4 leading-relaxed">
                  基于近 7 日 / 前 7 日精选动态聚合的方向判断。与 C 端主站同一信号引擎。
                </p>
              </div>
            )}
            <div className="mt-3 pt-3 border-t border-line-soft text-[12px] text-ink-4">
              {isOpen ? "收起 ↑" : "查看关联情报 →"}
            </div>
          </div>
          );
        })}
      </div>
    </div>
  );
}
