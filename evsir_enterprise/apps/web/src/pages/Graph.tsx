import { useState } from "react";
import Chart from "../components/Chart";

/* 图谱 / 脉络：与 C 端主站一致的实体关联网络 + 事件脉络 */

const NODES = [
  { name: "比亚迪", category: 0, value: 40 },
  { name: "大汉EV", category: 1, value: 22 },
  { name: "刀片电池", category: 2, value: 26 },
  { name: "弗迪电池", category: 0, value: 18 },
  { name: "宁德时代", category: 0, value: 34 },
  { name: "骁遥电池", category: 2, value: 20 },
  { name: "欧盟反补贴", category: 3, value: 24 },
  { name: "特斯拉", category: 0, value: 30 },
  { name: "小鹏", category: 0, value: 20 },
  { name: "图灵芯片", category: 2, value: 16 },
];
const LINKS = [
  { source: "比亚迪", target: "大汉EV" }, { source: "比亚迪", target: "刀片电池" },
  { source: "比亚迪", target: "弗迪电池" }, { source: "宁德时代", target: "骁遥电池" },
  { source: "欧盟反补贴", target: "比亚迪" }, { source: "欧盟反补贴", target: "特斯拉" },
  { source: "小鹏", target: "图灵芯片" }, { source: "大汉EV", target: "刀片电池" },
  { source: "比亚迪", target: "宁德时代" },
];

const THREADS = [
  { title: "欧盟对华电动车反补贴调查", steps: ["2024-10 初裁加征关税", "2025-07 终裁投票推迟", "2026-10 终裁税率微调", "2026-11 终裁投票"], count: 48 },
  { title: "比亚迪大汉系列换代", steps: ["2026-06 谍照曝光", "2026-09 工信部申报", "2026-10-11 正式上市"], count: 21 },
  { title: "固态电池量产竞赛", steps: ["2026-03 丰田公布时间表", "2026-08 宁德凝聚态装车", "2026-10 骁遥电池发布"], count: 35 },
];

export default function Graph() {
  const [tab, setTab] = useState<"graph" | "threads">("graph");
  return (
    <div>
      <p className="text-[13px] text-ink-4 mb-5">实体关联网络与事件发展脉络 · 后端实体图谱 API 驱动</p>
      <div className="flex gap-2 mb-6">
        <button onClick={() => setTab("graph")} className={`cat-tab ${tab === "graph" ? "active" : ""}`}>实体图谱</button>
        <button onClick={() => setTab("threads")} className={`cat-tab ${tab === "threads" ? "active" : ""}`}>新闻脉络</button>
      </div>

      {tab === "graph" ? (
        <div className="card p-5">
          <Chart
            height={480}
            option={{
              tooltip: {},
              legend: { data: ["公司", "产品", "技术", "事件"], bottom: 0, textStyle: { fontSize: 12 } },
              series: [{
                type: "graph", layout: "force",
                categories: [{ name: "公司" }, { name: "产品" }, { name: "技术" }, { name: "事件" }],
                data: NODES.map((n) => ({ ...n, symbolSize: n.value })),
                links: LINKS,
                roam: true,
                label: { show: true, fontSize: 12 },
                force: { repulsion: 220, edgeLength: 120 },
                lineStyle: { color: "#d1d9d5" },
                itemStyle: { color: "#176b75" },
                emphasis: { focus: "adjacency" },
              }],
            }}
          />
          <p className="text-[11.5px] text-ink-4 mt-2">可拖拽 / 缩放 · 点击节点下钻关联情报</p>
        </div>
      ) : (
        <div className="space-y-4">
          {THREADS.map((th) => (
            <div key={th.title} className="card card-hover p-5 cursor-pointer">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-[15px]">{th.title}</h3>
                <span className="badge bg-bg-sunk text-ink-3 num">{th.count} 条相关</span>
              </div>
              <div className="mt-4 flex items-center">
                {th.steps.map((s, i) => (
                  <div key={s} className="flex items-center flex-1 last:flex-none">
                    <div className="flex flex-col items-center text-center">
                      <span className="w-2.5 h-2.5 rounded-full bg-accent" />
                      <span className="text-[11.5px] text-ink-3 mt-1.5 whitespace-nowrap">{s}</span>
                    </div>
                    {i < th.steps.length - 1 && <div className="flex-1 h-px bg-line-strong mx-2 mb-6" />}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
