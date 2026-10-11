import { useState } from "react";
import Chart from "../components/Chart";

/* 财报中心：①品牌周报原文抓取 ②机构财报解读抓取 ③AI自有解读（图表为主+文字） */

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
  ["营收", "1750亿元", "+8.0%", true],
  ["净利润", "152亿元", "+10.1%", true],
  ["毛利率", "21.3%", "+1.2pct", true],
  ["汽车交付", "138万辆", "+22%", true],
  ["研发投入", "142亿元", "+18%", true],
  ["海外占比", "31%", "+6pct", true],
] as const;

export default function Financials() {
  const [company, setCompany] = useState(COMPANIES[0]);
  const [tab, setTab] = useState<"weekly" | "institution" | "ai">("ai");

  return (
    <div>
      <div className="flex gap-2 mb-5">
        {COMPANIES.map((c) => (
          <button key={c} onClick={() => setCompany(c)} className={`cat-tab ${company === c ? "active" : ""}`}>{c}</button>
        ))}
      </div>
      <div className="flex gap-6 border-b border-line mb-6 text-[14px]">
        {([["ai", "AI 解读"], ["weekly", "品牌周报原文"], ["institution", "机构解读"]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`pb-2.5 -mb-px ${tab === k ? "font-bold text-ink border-b-2 border-accent" : "text-ink-4 hover:text-ink"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "ai" && (
        <div className="animate-fade-up">
          <div className="card p-6 mb-5">
            <div className="flex items-center justify-between mb-1">
              <h3 className="section-title">{company} · 2026Q3 AI 解读</h3>
              <span className="badge bg-accent-soft text-accent-ink">AI 生成 · 图表为主</span>
            </div>
            <p className="text-[12px] text-ink-4 mb-4">基于财报原文 + 6 家机构解读 + 行业数据综合生成</p>
            <Chart
              height={300}
              option={{
                tooltip: { trigger: "axis" },
                legend: { data: ["营收（亿元）", "净利润（亿元）", "毛利率%（右轴）"], textStyle: { fontSize: 12 } },
                xAxis: { type: "category", data: ["2025Q4", "2026Q1", "2026Q2", "2026Q3"] },
                yAxis: [{ type: "value", name: "亿元" }, { type: "value", name: "%", max: 30 }],
                series: [
                  { name: "营收（亿元）", type: "bar", data: [1520, 1480, 1620, 1750], itemStyle: { color: "#176b75", borderRadius: [5, 5, 0, 0] } },
                  { name: "净利润（亿元）", type: "bar", data: [120, 105, 138, 152], itemStyle: { color: "#b8873a", borderRadius: [5, 5, 0, 0] } },
                  { name: "毛利率%（右轴）", type: "line", yAxisIndex: 1, data: [19.8, 19.1, 20.5, 21.3], smooth: true, itemStyle: { color: "#b3402a" } },
                ],
              }}
            />
            <div className="grid grid-cols-3 md:grid-cols-6 gap-3 mt-5">
              {METRICS.map(([k, v, d]) => (
                <div key={k} className="rounded-[10px] bg-bg-sunk p-3">
                  <div className="text-[11px] text-ink-4">{k}</div>
                  <div className="num text-[16px] font-bold mt-0.5">{v}</div>
                  <div className="text-[11px] text-ok-ink mt-0.5">{d} YoY</div>
                </div>
              ))}
            </div>
          </div>
          <div className="card p-6">
            <h4 className="font-bold text-[14px] mb-3">核心观点</h4>
            <div className="space-y-3 text-[13.5px] leading-[1.8] text-ink-2">
              <p><span className="font-semibold text-ink">盈利超预期：</span>营收环比增长 8%，主要由海外交付放量驱动；毛利率回升至 21.3%，规模效应抵消了价格战影响。</p>
              <p><span className="font-semibold text-ink">机构一致预期偏乐观：</span>6 家覆盖机构中 5 家上调目标价，核心分歧在于 Q4 欧盟反补贴终裁对欧洲定价体系的扰动幅度。</p>
              <p><span className="font-semibold text-ink">风险提示：</span>研发投入强度维持高位，固态电池产线资本开支进入兑现期，短期自由现金流承压。</p>
            </div>
          </div>
        </div>
      )}

      {tab === "weekly" && (
        <div className="space-y-4 animate-fade-up">
          <p className="text-[12.5px] text-ink-4">抓取自品牌官方投资者关系渠道，作为 AI 解读的原始材料</p>
          {BRAND_WEEKLY.map((w) => (
            <article key={w.title} className="card card-hover p-5 cursor-pointer">
              <div className="text-[11.5px] text-ink-4">{w.source} · <span className="num">{w.date}</span></div>
              <h3 className="font-bold text-[15px] mt-1">{w.title}</h3>
              <p className="text-[13px] text-ink-3 mt-1">{w.desc}</p>
            </article>
          ))}
        </div>
      )}

      {tab === "institution" && (
        <div className="space-y-4 animate-fade-up">
          <p className="text-[12.5px] text-ink-4">抓取各大机构财报解读文章，聚合多方观点</p>
          {INSTITUTIONS.map((r) => (
            <article key={r.title} className="card card-hover p-5 cursor-pointer">
              <div className="flex items-center gap-2 text-[11.5px] text-ink-4">
                <span className="font-semibold text-ink-2">{r.org}</span> · <span className="num">{r.date}</span>
                <span className="badge bg-[var(--ok-ink)]/10 text-ok-ink ml-auto">{r.rating}</span>
              </div>
              <h3 className="font-bold text-[15px] mt-1.5">{r.title}</h3>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
