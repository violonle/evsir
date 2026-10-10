import Chart from "../components/Chart";
import { PageDesc, StatCard } from "../components/ui";

export default function Dashboard() {
  return (
    <div>
      <PageDesc>今日行业动态一览 · 数据更新于 10 分钟前</PageDesc>

      <div className="grid grid-cols-4 gap-5 mb-6">
        <StatCard label="今日情报" value="128" delta="较昨日 +12%" />
        <StatCard label="高评分情报 (85+)" value="23" delta="较昨日 +8%" />
        <StatCard label="活跃实体" value="46" delta="较昨日 +5%" />
        <StatCard label="趋势信号" value="12" delta="较昨日 -3%" up={false} />
      </div>

      <div className="grid grid-cols-2 gap-5 mb-6">
        <div className="card p-5">
          <div className="font-bold mb-1">近 7 日情报量趋势</div>
          <div className="text-xs text-slate-400 mb-3">按 AI 评分分层</div>
          <Chart
            height={280}
            option={{
              tooltip: { trigger: "axis" },
              legend: { data: ["85+ 高价值", "75-84", "75以下"] },
              xAxis: { type: "category", data: ["10-05", "10-06", "10-07", "10-08", "10-09", "10-10", "10-11"] },
              yAxis: { type: "value" },
              series: [
                { name: "85+ 高价值", type: "line", smooth: true, data: [18, 22, 19, 25, 23, 27, 23], itemStyle: { color: "#2563eb" } },
                { name: "75-84", type: "line", smooth: true, data: [42, 45, 40, 48, 51, 49, 52], itemStyle: { color: "#94a3b8" } },
                { name: "75以下", type: "line", smooth: true, data: [60, 58, 62, 55, 59, 61, 53], itemStyle: { color: "#e2e8f0" } },
              ],
            }}
          />
        </div>
        <div className="card p-5">
          <div className="font-bold mb-1">情报品类分布</div>
          <div className="text-xs text-slate-400 mb-3">近 7 日占比</div>
          <Chart
            height={280}
            option={{
              tooltip: { trigger: "item" },
              series: [
                {
                  type: "pie",
                  radius: ["42%", "68%"],
                  data: [
                    { value: 32, name: "新车" },
                    { value: 24, name: "供应链" },
                    { value: 18, name: "政策" },
                    { value: 14, name: "技术" },
                    { value: 12, name: "市场" },
                  ],
                },
              ],
            }}
          />
        </div>
      </div>

      <div className="card p-5">
        <div className="font-bold mb-4">今日高价值情报 Top 5</div>
        <div className="space-y-3">
          {[
            ["欧盟拟对中国产电动车反补贴终裁税率微调，11月投票", "政策", 89],
            ["比亚迪大汉EV上市，CLTC续航最高1008公里", "新车", 88],
            ["宁德时代骁遥超级增混电池发布：纯电续航超400km", "技术", 87],
            ["马斯克确认与台积电讨论Terafab芯片制造合作", "供应链", 86],
            ["小鹏图灵AI芯片流片成功，单颗算力2250TOPS", "技术", 85],
          ].map(([t, c, s]) => (
            <div key={t as string} className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0">
              <div className="flex items-center gap-3">
                <span className="badge bg-brand-50 text-brand-600">{c}</span>
                <span className="text-sm font-medium">{t}</span>
              </div>
              <span className="font-bold text-brand-600">{s}分</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
