import Chart from "../components/Chart";
import { PageDesc } from "../components/ui";

export default function Financials() {
  return (
    <div>
      <PageDesc>上市公司财报库 · 关键指标解读 · 同业对比</PageDesc>
      <div className="card p-5 mb-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="font-bold text-lg">比亚迪 · 2026Q3</div>
            <div className="text-xs text-slate-400">财报来源：公司公告 · 披露于 10-28</div>
          </div>
          <div className="flex gap-2">
            {["比亚迪", "特斯拉", "小鹏"].map((c, i) => (
              <button key={c} className={`px-3 py-1 rounded-full text-sm ${i === 0 ? "bg-ink-900 text-white" : "bg-slate-100"}`}>
                {c}
              </button>
            ))}
          </div>
        </div>
        <Chart
          height={300}
          option={{
            tooltip: { trigger: "axis" },
            legend: { data: ["营收（亿元）", "净利润（亿元）"] },
            xAxis: { type: "category", data: ["2025Q4", "2026Q1", "2026Q2", "2026Q3"] },
            yAxis: { type: "value" },
            series: [
              { name: "营收（亿元）", type: "bar", data: [1520, 1480, 1620, 1750], itemStyle: { color: "#2563eb", borderRadius: [6, 6, 0, 0] } },
              { name: "净利润（亿元）", type: "bar", data: [120, 105, 138, 152], itemStyle: { color: "#f59e0b", borderRadius: [6, 6, 0, 0] } },
            ],
          }}
        />
        <div className="grid grid-cols-4 gap-4 mt-4">
          {[
            ["毛利率", "21.3%", "+1.2pct"],
            ["研发投入", "142亿元", "+18%"],
            ["汽车交付", "138万辆", "+22%"],
            ["海外占比", "31%", "+6pct"],
          ].map(([k, v, d]) => (
            <div key={k} className="rounded-xl bg-slate-50 p-4">
              <div className="text-xs text-slate-500">{k}</div>
              <div className="text-xl font-bold mt-1">{v}</div>
              <div className="text-xs text-emerald-600 mt-1">{d} YoY</div>
            </div>
          ))}
        </div>
      </div>
      <div className="card p-5">
        <div className="font-bold mb-2">AI 指标解读</div>
        <p className="text-sm text-slate-600 leading-relaxed">
          本季度营收环比增长 8%，主要由海外交付放量驱动；毛利率回升至 21.3%，规模效应抵消了价格战影响。
          研发投入强度维持高位，固态电池产线资本开支进入兑现期。关注 Q4 欧盟反补贴终裁对欧洲定价的影响。
        </p>
      </div>
    </div>
  );
}
