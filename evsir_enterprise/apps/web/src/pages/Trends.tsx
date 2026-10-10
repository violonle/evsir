import { EmptyState, PageDesc } from "../components/ui";

export default function Trends() {
  return (
    <div>
      <PageDesc>信号趋势 · 基于 7 日 / 前 7 日 publication 聚合的方向判断</PageDesc>
      <EmptyState
        title="趋势看板即将接入"
        desc="后端 trend_reports 已就绪，前端将展示热度曲线、方向箭头（上升/持平/下降）与关联信号列表。"
      />
    </div>
  );
}
