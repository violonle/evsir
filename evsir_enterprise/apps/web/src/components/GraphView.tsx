/* 完整移植 C 端 GraphView（d3 力导图）：样式 / 布局 / 交互设定一致 */
import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { theme, GRAPH_TYPE_COLORS } from "../lib/theme";

export interface GraphNode extends d3.SimulationNodeDatum {
  id: string;
  name: string;
  type: string;
  description?: string;
}
export interface GraphLink extends d3.SimulationLinkDatum<GraphNode> {
  relationType?: string;
  confidence: number;
}
export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

const TYPE_COLORS: Record<string, string> = GRAPH_TYPE_COLORS;
export const TYPE_NAMES: Record<string, string> = {
  company: "公司",
  product: "产品",
  technology: "技术",
  person: "人物",
  event: "事件",
};
export { TYPE_COLORS };

function filterByType(data: GraphData, activeType: string): GraphData {
  if (activeType === "all") return data;
  const nodes = data.nodes.filter((n) => n.type === activeType);
  const ids = new Set(nodes.map((n) => n.id));
  const links = data.links.filter((l) => {
    const s = typeof l.source === "string" ? l.source : (l.source as GraphNode).id;
    const t = typeof l.target === "string" ? l.target : (l.target as GraphNode).id;
    return ids.has(s) && ids.has(t);
  });
  return { nodes, links };
}

export default function GraphView({
  data, onNodeClick, height = 620, activeType = "all",
}: {
  data: GraphData;
  onNodeClick?: (node: GraphNode) => void;
  height?: number;
  activeType?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [showSingles, setShowSingles] = useState(activeType !== "all");
  const typeData = useMemo(() => filterByType(data, activeType), [data, activeType]);

  useEffect(() => { setShowSingles(activeType !== "all"); }, [activeType]);

  const connectedNodeIds = useMemo(() => {
    const ids = new Set<string>();
    typeData.links.forEach((link) => {
      ids.add(typeof link.source === "string" ? link.source : (link.source as GraphNode).id);
      ids.add(typeof link.target === "string" ? link.target : (link.target as GraphNode).id);
    });
    return ids;
  }, [typeData.links]);

  const displayData = useMemo(() => {
    if (showSingles) return typeData;
    return {
      nodes: typeData.nodes.filter((n) => connectedNodeIds.has(n.id)),
      links: typeData.links,
    };
  }, [typeData, connectedNodeIds, showSingles]);

  useEffect(() => {
    if (!containerRef.current || !displayData.nodes.length) return;
    const container = containerRef.current;
    const width = container.clientWidth;
    d3.select(container).selectAll("*").remove();

    const svg = d3.select(container).append("svg")
      .attr("width", width).attr("height", height)
      .attr("viewBox", [0, 0, width, height])
      .style("background", theme.bgSunk)
      .style("border-radius", "0");

    svg.append("defs").selectAll("marker").data(["arrow"]).join("marker")
      .attr("id", "arrow").attr("viewBox", "0 -5 10 10")
      .attr("refX", 20).attr("refY", 0)
      .attr("markerWidth", 5).attr("markerHeight", 5).attr("orient", "auto")
      .append("path").attr("fill", theme.ink4).attr("d", "M0,-5L10,0L0,5");

    const simulation = d3.forceSimulation<GraphNode>(displayData.nodes)
      .force("link", d3.forceLink<GraphNode, GraphLink>(displayData.links).id((d) => d.id).distance(80))
      .force("charge", d3.forceManyBody().strength(-200))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force("collision", d3.forceCollide().radius(25));

    const g = svg.append("g").attr("class", "graph-container");
    const zoom = d3.zoom<SVGSVGElement, unknown>().scaleExtent([0.3, 3])
      .on("zoom", (event) => { g.attr("transform", event.transform); });
    svg.call(zoom);

    const link = g.append("g").attr("class", "links")
      .attr("stroke", theme.lineStrong).attr("stroke-opacity", 0.8)
      .selectAll("line").data(displayData.links).join("line")
      .attr("stroke-width", (d) => Math.max(1, d.confidence * 2));

    const dragBehavior = d3.drag<SVGGElement, GraphNode>()
      .on("start", (event, d) => { if (!event.active) simulation.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; })
      .on("drag", (event, d) => { d.fx = event.x; d.fy = event.y; })
      .on("end", (event, d) => { if (!event.active) simulation.alphaTarget(0); d.fx = null; d.fy = null; });

    const node = g.append("g").attr("class", "nodes")
      .selectAll<SVGGElement, GraphNode>("g").data(displayData.nodes).join("g")
      .attr("cursor", "grab").call(dragBehavior);

    node.append("circle").attr("r", 16)
      .attr("fill", (d) => TYPE_COLORS[d.type] || theme.ink4)
      .attr("opacity", 0.2).attr("filter", "blur(4px)");
    node.append("circle").attr("r", 12)
      .attr("fill", (d) => TYPE_COLORS[d.type] || theme.ink4)
      .attr("stroke", theme.surface).attr("stroke-width", 2)
      .style("transition", "all 0.2s ease");
    node.append("text")
      .text((d) => (d.name.length > 6 ? d.name.slice(0, 6) + "..." : d.name))
      .attr("x", 18).attr("y", 4).attr("font-size", "11px").attr("font-weight", "500")
      .attr("fill", theme.ink3).attr("font-family", "system-ui, -apple-system, sans-serif");
    node.append("text")
      .text((d) => TYPE_NAMES[d.type] || d.type)
      .attr("x", 18).attr("y", 16).attr("font-size", "9px")
      .attr("fill", theme.ink4).attr("font-family", "system-ui, -apple-system, sans-serif");

    node.on("mouseenter", function () {
      d3.select(this).select("circle:nth-child(2)").transition().duration(200).attr("r", 16).attr("stroke-width", 3);
    }).on("mouseleave", function () {
      d3.select(this).select("circle:nth-child(2)").transition().duration(200).attr("r", 12).attr("stroke-width", 2);
    });
    // 区分点击与拖拽：移动超过 5px 视为拖拽，不触发点击
    let downX = 0, downY = 0;
    node.on("mousedown", (event) => { downX = event.x; downY = event.y; });
    node.on("click", (event, d) => {
      event.stopPropagation();
      if (Math.hypot(event.x - downX, event.y - downY) > 5) return;
      onNodeClick?.(d);
    });

    simulation.on("tick", () => {
      link
        .attr("x1", (d) => (d.source as GraphNode).x!).attr("y1", (d) => (d.source as GraphNode).y!)
        .attr("x2", (d) => (d.target as GraphNode).x!).attr("y2", (d) => (d.target as GraphNode).y!);
      node.attr("transform", (d) => `translate(${d.x},${d.y})`);
    });

    const controls = svg.append("g").attr("class", "controls").attr("transform", `translate(${width - 50}, 20)`);
    const btn = (y: number, label: string, fn: () => void) => {
      controls.append("rect").attr("x", 0).attr("y", y).attr("width", 32).attr("height", 28)
        .attr("rx", 6).attr("fill", theme.surface).attr("stroke", theme.line).attr("cursor", "pointer")
        .on("click", fn);
      controls.append("text").attr("x", 16).attr("y", y + 19).attr("text-anchor", "middle")
        .attr("font-size", "16px").attr("font-weight", "bold").attr("fill", theme.ink3)
        .attr("pointer-events", "none").text(label);
    };
    btn(0, "+", () => { svg.transition().call(zoom.scaleBy, 1.3); });
    btn(34, "−", () => { svg.transition().call(zoom.scaleBy, 0.7); });
    btn(68, "⟲", () => { svg.transition().call(zoom.transform, d3.zoomIdentity); });

    return () => { simulation.stop(); };
  }, [displayData, height, onNodeClick]);

  const singleCount = typeData.nodes.length - displayData.nodes.length;
  return (
    <div>
      <div ref={containerRef} style={{ height }} />
      {singleCount > 0 && (
        <button onClick={() => setShowSingles(!showSingles)} className="mt-2 text-[12px] text-accent-ink hover:underline">
          {showSingles ? "隐藏" : "显示"} {singleCount} 个孤立节点
        </button>
      )}
    </div>
  );
}

export function GraphLegend({ activeType, onSelect }: { activeType: string; onSelect: (t: string) => void }) {
  const types = ["all", "company", "product", "technology", "person", "event"];
  return (
    <div className="flex flex-wrap gap-2 mt-3">
      {types.map((t) => (
        <button
          key={t}
          onClick={() => onSelect(t)}
          className={`flex items-center gap-1.5 border px-3 py-1.5 text-[12px] font-medium transition rounded-full ${
            activeType === t ? "border-accent bg-accent-soft text-ink" : "border-line bg-surface text-ink-3 hover:border-line-strong hover:text-ink"
          }`}
        >
          {t !== "all" && <span className="w-2.5 h-2.5 rounded-full" style={{ background: TYPE_COLORS[t] }} />}
          {t === "all" ? "全部类型" : TYPE_NAMES[t]}
        </button>
      ))}
    </div>
  );
}
