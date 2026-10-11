import { useEffect, useState } from "react";
import Chart from "../components/Chart";
import { theme } from "../lib/theme";
import { api, type ApiFinancials } from "../lib/api";

/* 财报中心（综合型页面）：
   上方：财报原文（品牌周报抓取 + 关键指标）
   下方：机构解读 + 平台 AI 解读 */

const COMPANIES = [
  { id: "byd", name: "比亚迪" },
  { id: "tesla", name: "特斯拉" },
  { id: "catl", name: "宁德时代" },
  { id: "nio", name: "蔚来" },
];

const METRIC_LABELS: Record<string, string> = {
  revenue: "营收", net_profit: "净利润", gross_margin: "毛利率",
  deliveries: "汽车交付", rd_expense: "研发投入", overseas_ratio: "海外占比",
};

const FALLBACK_METRICS = [
  ["营收", "1750亿元", "+8.0%"],
  ["净利润", "152亿元", "+10.1%"],
  ["毛利率", "21.3%", "+1.2pct"],
  ["汽车交付", "138万辆", "+22%"],
  ["研发投入", "142亿元", "+18%"],
  ["海外占比", "31%", "+6pct"],
] as const;

export default function Financials() {
  const [company, setCompany] = useState(COMPANIES[0]);
  const [data, setData] = useState<ApiFinancials | null>(null);
  const [gated, setGated] = useState(false);

  useEffect(() => {
    setGated(false);
    api.financials(company.id, "2026Q3").then((d) => {
      if (d) setData(d);
      else setGated(true);
    });
  }, [company]);

  const metrics = data?.report?.metrics ?? null;

  return (
    <div>
      <div className="flex gap-2 mb-6">
        {COMPANIES.map((c) => (
          <button key={c.id} onClick={() => setCompany(c)} className={`cat-tab ${company.id === c.id ? "active" : ""}`}>{c.name}</button>
        ))}
      </div>

      {gated && (
        <div className="card p-6 mb-6 text-center text-[13px] text-ink-4">
          财报中心需要高级及以上会员 · 当前显示演示数据
        </div>
      )}

      {/* 上：财报原文 */}
      <section className="card p-6 mb-6">
        <div className="flex items-center justify-between mb-1">
          <h2 className="section-title">{company.name} · 2026Q3 财报原文</h2>
          <span className="badge bg-bg-sunk text-ink-3">抓取自品牌官方渠道</span>
        </div>
        <p className="text-[12px] text-ink-4 mb-4">
          {data?.report?.report.summary ?? "披露于 10-28 · 来源：公司公告 / 投资者关系周报"}
        </p>
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {(metrics
            ? metrics.map((m) => [METRIC_LABELS[m.metricKey] ?? m.metricKey, `${m.metricValue ?? "-"}${m.unit ?? ""}`, ""] as const)
            : FALLBACK_METRICS
          ).map(([k, v, d]) => (
            <div key={k} className="rounded-[10px] bg-bg-sunk p-3">
              <div className="text-[11px] text-ink-4">{k}</div>
              <div className="num text-[16px] font-bold mt-0.5">{v}</div>
              {d ? <div className="text-[11px] text-ok-ink mt-0.5">{d} YoY</div> : null}
            </div>
          ))}
        </div>
        <div className="mt-4 pt-4 border-t border-line-soft">
          <p className="text-[11px] font-semibold tracking-[0.15em] text-ink-4 mb-2">品牌投资者周报（原文抓取）</p>
          <div className="space-y-2">
            {(data?.brandWeekly.length ? data.brandWeekly : [
              { title: "比亚迪投资者周报 · 第41周", sourceName: "比亚迪投资者关系", summary: "周销量、大汉EV订单、海外交付进展" },
            ]).map((w) => (
              <div key={w.title} className="flex items-center justify-between py-1.5 text-[13px] cursor-pointer group">
                <span className="text-ink-2 group-hover:text-accent">{w.title} <span className="text-ink-4 text-[12px]">· {w.summary}</span></span>
                <span className="text-[11.5px] text-ink-4 shrink-0">{w.sourceName} →</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 下：机构解读 + AI 解读 */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section>
          <h2 className="section-title !text-[16px] mb-3">机构解读 <span className="text-[11px] font-normal text-ink-4 ml-1">抓取各大机构财报点评</span></h2>
          <div className="space-y-3">
            {(data?.institutions.length ? data.institutions : [
              { title: "比亚迪三季报点评：盈利超预期，规模效应持续释放", sourceName: "中金公司" },
              { title: "BYD 3Q26 Review: Margin Recovery on Track", sourceName: "摩根士丹利" },
            ]).map((r) => (
              <article key={r.title} className="card card-hover p-4 cursor-pointer">
                <div className="flex items-center gap-2 text-[11.5px] text-ink-4">
                  <span className="font-semibold text-ink-2">{r.sourceName}</span>
                </div>
                <h3 className="font-bold text-[14px] mt-1.5 leading-[1.55]">{r.title}</h3>
              </article>
            ))}
          </div>
        </section>

        <section>
          <h2 className="section-title !text-[16px] mb-3">AI 解读 <span className="text-[11px] font-normal text-ink-4 ml-1">本平台生成 · 图表为主</span></h2>
          <div className="card p-5">
            <Chart
              height={240}
              option={{
                tooltip: { trigger: "axis" },
                legend: { data: ["营收（亿元）", "毛利率%（右轴）"], textStyle: { fontSize: 11 } },
                xAxis: { type: "category", data: ["2025Q4", "2026Q1", "2026Q2", "2026Q3"] },
                yAxis: [{ type: "value" }, { type: "value", max: 30 }],
                series: [
                  { name: "营收（亿元）", type: "bar", data: [1520, 1480, 1620, 1750], itemStyle: { color: theme.accent, borderRadius: [5, 5, 0, 0] } },
                  { name: "毛利率%（右轴）", type: "line", yAxisIndex: 1, data: [19.8, 19.1, 20.5, 21.3], smooth: true, itemStyle: { color: theme.hot } },
                ],
              }}
            />
            <div className="mt-4 space-y-2.5 text-[13px] leading-[1.75] text-ink-2">
              <p>{data?.analysis?.body ?? "盈利超预期：营收环比 +8%，海外交付放量是主因；毛利率回升至 21.3%。机构分歧点在 Q4 欧盟终裁对欧洲定价的扰动幅度。"}</p>
            </div>
            <p className="text-[11px] text-ink-4 mt-3">基于财报原文 + 机构解读 + 行业数据综合生成</p>
          </div>
        </section>
      </div>
    </div>
  );
}
