import { useEffect, useState } from "react";
import Chart from "../components/Chart";
import { theme } from "../lib/theme";
import { HOT, TRENDS, type HotEntry, type Trend } from "../data/mock";
import { api, type ApiHotEntry, type ApiTrend, type ApiMeUser } from "../lib/api";
import { HotStrip, TrendRow } from "../components/feed";
import CustomizeForm from "../components/CustomizeForm";

/** 按时间问候：5-9 早上好，9-12 上午好，12-14 中午好，14-18 下午好，18-23 晚上好，23-5 夜深了 */
function timeGreeting(hour: number): string {
  if (hour >= 5 && hour < 9) return "早上好";
  if (hour >= 9 && hour < 12) return "上午好";
  if (hour >= 12 && hour < 14) return "中午好";
  if (hour >= 14 && hour < 18) return "下午好";
  if (hour >= 18 && hour < 23) return "晚上好";
  return "夜深了";
}

/* 工作台：今日概览 · 企业视角的情报驾驶舱 */

const STATS = [
  { label: "今日精选情报", value: "128", delta: "+12%", up: true },
  { label: "高价值 (85+)", value: "23", delta: "+8%", up: true },
  { label: "观察清单更新", value: "18", delta: "+5", up: true },
  { label: "趋势信号", value: "12", delta: "-3%", up: false },
];

export default function Dashboard() {
  const [hot, setHot] = useState<(HotEntry | ApiHotEntry)[]>(HOT);
  const [trends, setTrends] = useState<(Trend | ApiTrend)[]>(TRENDS);
  const [showCustomize, setShowCustomize] = useState(false);
  const [planCount, setPlanCount] = useState(0);
  const [me, setMe] = useState<ApiMeUser | null>(null);
  useEffect(() => {
    api.hot().then((d) => { if (d && d.length) setHot(d); });
    api.trends().then((d) => { if (d && d.length) setTrends(d); });
    api.customPlans().then((d) => { if (d) setPlanCount(d.length); });
    api.me().then((d) => { if (d?.user) setMe(d.user); });
  }, []);

  const greeting = timeGreeting(new Date().getHours());
  const name = me?.displayName || me?.email?.split("@")[0] || "";
  return (
    <div>
      <div className="editorial-headline text-[26px] text-ink">
        {greeting}{name ? `，${name}` : ""}，今日行业动态一览
      </div>
      <p className="text-[13px] text-ink-4 mt-1 mb-6">数据更新于 10 分钟前 · 钻石版全量可见</p>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {STATS.map((s) => (
          <div key={s.label} className="card p-5">
            <div className="text-[12.5px] text-ink-4">{s.label}</div>
            <div className="num text-[30px] font-bold mt-1 text-ink">{s.value}</div>
            <div className={`text-[11.5px] mt-1.5 font-medium ${s.up ? "text-ok-ink" : "text-ink-4"}`}>
              {s.up ? "▲" : "▼"} {s.delta} <span className="text-ink-4 font-normal">较昨日</span>
            </div>
          </div>
        ))}
      </div>

      {/* 定制入口 */}
      <button
        onClick={() => setShowCustomize(true)}
        className="card card-hover w-full p-5 mb-6 flex items-center gap-4 text-left overflow-hidden relative"
      >
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(80%_120%_at_0%_50%,var(--accent-soft),transparent_60%)]" />
        <div className="relative w-11 h-11 rounded-full bg-accent text-white flex items-center justify-center text-[20px] shrink-0">✦</div>
        <div className="relative flex-1">
          <div className="font-bold text-[15px]">即刻开始，定制贵司专属的信息 follow 方案吧！</div>
          <div className="text-[12.5px] text-ink-4 mt-0.5">
            {planCount > 0 ? `已创建 ${planCount} 个定制方案 · ` : ""}关键字 + 信源 + 更新周期，一页看尽你关心的一切
          </div>
        </div>
        <span className="relative btn-primary shrink-0">去定制 →</span>
      </button>
      {showCustomize && (
        <CustomizeForm
          onClose={() => setShowCustomize(false)}
          onDone={() => {
            setShowCustomize(false);
            api.customPlans().then((d) => { if (d) setPlanCount(d.length); });
            window.dispatchEvent(new Event("custom-plans-changed"));
          }}
        />
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_290px]">
        <div className="min-w-0 space-y-6">
          <HotStrip entries={hot} />
          <div className="card p-5">
            <h3 className="section-title !text-[15px] mb-1">近 7 日情报量趋势</h3>
            <p className="text-[11.5px] text-ink-4 mb-3">按 AI 评分分层</p>
            <Chart
              height={260}
              option={{
                tooltip: { trigger: "axis" },
                legend: { data: ["85+ 高价值", "75-84", "75以下"], textStyle: { fontSize: 12 } },
                xAxis: { type: "category", data: ["10-05", "10-06", "10-07", "10-08", "10-09", "10-10", "10-11"] },
                yAxis: { type: "value" },
                series: [
                  { name: "85+ 高价值", type: "line", smooth: true, data: [18, 22, 19, 25, 23, 27, 23], itemStyle: { color: theme.accent } },
                  { name: "75-84", type: "line", smooth: true, data: [42, 45, 40, 48, 51, 49, 52], itemStyle: { color: theme.ink4 } },
                  { name: "75以下", type: "line", smooth: true, data: [60, 58, 62, 55, 59, 61, 53], itemStyle: { color: theme.lineStrong } },
                ],
              }}
            />
          </div>
        </div>
        <aside className="space-y-7">
          <section>
            <h3 className="section-title !text-[15px] mb-1">趋势雷达</h3>
            <div>{trends.slice(0, 4).map((t) => <TrendRow key={t.slug} trend={t} />)}</div>
          </section>
          <section className="card p-5">
            <h3 className="section-title !text-[15px] mb-3">快捷入口</h3>
            <div className="grid grid-cols-2 gap-2">
              {[["情报中心", "/intel"], ["报告中心", "/reports"], ["财报中心", "/financials"], ["数据服务", "/data"]].map(([label, to]) => (
                <a key={to} href={to} className="well rounded-[10px] px-3 py-2.5 text-[13px] text-ink-2 hover:text-accent-ink text-center">
                  {label}
                </a>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
