import { EmptyState, PageDesc } from "../components/ui";

export default function Graph() {
  return (
    <div>
      <PageDesc>实体图谱与事件脉络 · 公司 / 产品 / 技术 / 人物关联网络</PageDesc>
      <EmptyState
        title="图谱可视化即将接入"
        desc="后端实体图谱 API（entities / entity_relations）已就绪，前端将用 ECharts Graph 渲染公司—产品—技术关联网络，支持缩放、筛选与实体下钻。"
      />
    </div>
  );
}
