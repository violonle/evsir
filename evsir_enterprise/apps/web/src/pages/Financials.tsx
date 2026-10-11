import { useState } from "react";
import Chart from "../components/Chart";
import { theme } from "../lib/theme";

/* 财报中心（综合型页面）：
   上方：财报原文（品牌周报抓取 + 关键指标）
   下方：机构解读 + 平台 AI 解读 */

const COMPANIES = ["比亚迪", "特斯拉", "宁德时代", "小鹏"];

const BRAND_WEEKLY = [
  { title: "比亚迪投资者周报 · 第41周", source: "比亚迪投资者关系", date: "10-11", desc: "周销量、大汉EV订单、海外交付进展" },
  { title: "比亚迪投资者周报 · 第40周", source: "比亚迪投资者关系", date: "10-04", desc: "9月销量快报、云辇产能爬坡" },
];

const INSTITUTIONS = [
  { org: "中金公司", title: "比亚迪三季报点评：盈利超预期，规模效应持续释放", date: "10-29", rating: "跑赢行业" },
  { org: "摩根士丹利", title: "BYD 3Q26 Review: Margin Recovery on Track", date: "10-29", rating: "Overweight" },
  { org: "高盛", title: "比亚迪：海外放量打开第二增长曲线", date: "10-28", rating: "买入" },
];

const METRICS = [
  ["营收", "1750亿元", "+8.0%"],
  ["净利润", "152亿元", "+10.1%"],
  ["毛利率", "21.3%", "+1.2pct"],
  ["汽车交付", "138万辆", "+22%"],
  ["研发投入", "142亿元", "+18%"],
  ["海外占比", "31%", "+6pct"],
] as const;

export default function Financials() {
  const [company, setCompany] = useState(COMPANIES[0]);
  return (
    <div>
      <div className="flex gap-2 mb-6">
        {COMPANIES.map((c) => (
          <button key={c} onClick={() => setCompany(c)} className={`cat-tab ${company === c ? "active" : ""}`}>{c}</button>
        ))}
      </div>

      {/* 上：财报原文 */}
      <section className="card p-6 mb-6">
        <div className="flex items-center justify-between mb-1">
          <h2 className="section-title">{company} · 2026Q3 财报原文</h2>
          <span className="badge bg-bg-sunk text-ink-3">抓取自品牌官方渠道</span>
        </div>
        <p className="text-[12px] text-ink-4 mb-4">披露于 10-28 · 来源：公司公告 / 投资者关系周报</p>
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {METRICS.map(([k, v, d]) => (
            <div key={k} className="rounded-[10px] bg-bg-sunk p-3">
              <div className="text-[11px] text-ink-4">{k}</div>
              <div className="num text-[16px] font-bold mt-0.5">{v}</div>
              <div className="text-[11px] text-ok-ink mt-0.5">{d} YoY</div>
            </div>
          ))}
        </div>
        <div className="mt-4 pt-4 border-t border-line-soft">
          <p className="text-[11px] font-semibold tracking-[0.15em] text-ink-4 mb-2">品牌投资者周报（原文抓取）</p>
          <div className="space-y-2">
            {BRAND_WEEKLY.map((w) => (
              <div key={w.title} className="flex items-center justify-between py-1.5 text-[13px] cursor-pointer group">
                <span className="text-ink-2 group-hover:text-accent">{w.title} <span className="text-ink-4 text-[12px]">· {w.desc}</span></span>
                <span className="num text-[11.5px] text-ink-4 shrink-0">{w.date} →</span>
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
            {INSTITUTIONS.map((r) => (
              <article key={r.title} className="card card-hover p-4 cursor-pointer">
                <div className="flex items-center gap-2 text-[11.5px] text-ink-4">
                  <span className="font-semibold text-ink-2">{r.org}</span> · <span className="num">{r.date}</span>
                  <span className="badge bg-[var(--ok-ink)]/10 text-ok-ink ml-auto">{r.rating}</span>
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
              <p><span className="font-semibold text-ink">盈利超预期：</span>营收环比 +8%，海外交付放量是主因；毛利率回升至 21.3%。</p>
              <p><span className="font-semibold text-ink">机构分歧点：</span>6 家机构 5 家上调目标价，分歧在 Q4 欧盟终裁对欧洲定价的扰动幅度。</p>
              <p><span className="font-semibold text-ink">风险：</span>研发高投入 + 固态电池资本开支，短期自由现金流承压。</p>
            </div>
            <p className="text-[11px] text-ink-4 mt-3">基于财报原文 + 6 家机构解读 + 行业数据综合生成</p>
          </div>
        </section>
      </div>
    </div>
  );
}
