"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import { Link } from "react-router";
import * as d3 from "d3";
import { filterGraphDataByType, type GraphData, type GraphLink, type GraphNode } from "./filter";

export type { GraphData, GraphLink, GraphNode } from "./filter";

interface GraphViewProps {
  data: GraphData;
  onNodeClick?: (node: GraphNode) => void;
  height?: number;
  activeType?: string;
}

const TYPE_COLORS: Record<string, string> = {
  company: "var(--graph-company, #1a1a1a)",
  product: "var(--accent, #2455d9)",
  technology: "#7998e6",
  person: "#ec9521",
  event: "#173fab",
};

const TYPE_NAMES: Record<string, string> = {
  company: "公司",
  product: "产品",
  technology: "技术",
  person: "人物",
  event: "事件",
};

export default function GraphView({ data, onNodeClick, height = 600, activeType = "all" }: GraphViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [showSingles, setShowSingles] = useState(activeType !== "all");
  const typeData = useMemo(() => filterGraphDataByType(data, activeType), [data, activeType]);

  useEffect(() => {
    setShowSingles(activeType !== "all");
  }, [activeType]);

  const connectedNodeIds = useMemo(() => {
    const nodeIds = new Set<string>();
    typeData.links.forEach((link) => {
      const sourceId = typeof link.source === "string" ? link.source : link.source.id;
      const targetId = typeof link.target === "string" ? link.target : link.target.id;
      nodeIds.add(sourceId);
      nodeIds.add(targetId);
    });
    return nodeIds;
  }, [typeData.links]);

  const { filteredData, singleNodes } = useMemo(() => {
    const filteredNodes = typeData.nodes.filter((node) => connectedNodeIds.has(node.id));
    const singleNodes = typeData.nodes.filter((node) => !connectedNodeIds.has(node.id));
    return {
      filteredData: { nodes: filteredNodes, links: typeData.links },
      singleNodes,
    };
  }, [typeData, connectedNodeIds]);

  const displayData = showSingles ? typeData : filteredData;

  useEffect(() => {
    if (!containerRef.current || !displayData.nodes.length) return;

    const container = containerRef.current;
    const width = container.clientWidth;

    d3.select(container).selectAll("*").remove();

    const svg = d3
      .select(container)
      .append("svg")
      .attr("width", width)
      .attr("height", height)
      .attr("viewBox", [0, 0, width, height])
      .style("background", "var(--muted-soft, #f8fafc)")
      .style("border-radius", "10px");

    svg
      .append("defs")
      .selectAll("marker")
      .data(["arrow"])
      .join("marker")
      .attr("id", "arrow")
      .attr("viewBox", "0 -5 10 10")
      .attr("refX", 20)
      .attr("refY", 0)
      .attr("markerWidth", 5)
      .attr("markerHeight", 5)
      .attr("orient", "auto")
      .append("path")
      .attr("fill", "#94a3b8")
      .attr("d", "M0,-5L10,0L0,5");

    const simulation = d3
      .forceSimulation<GraphNode>(displayData.nodes)
      .force(
        "link",
        d3
          .forceLink<GraphNode, GraphLink>(displayData.links)
          .id((d) => d.id)
          .distance(80)
      )
      .force("charge", d3.forceManyBody().strength(-200))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force("collision", d3.forceCollide().radius(25));

    const g = svg.append("g").attr("class", "graph-container");

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.3, 3])
      .on("zoom", (event) => {
        g.attr("transform", event.transform);
      });

    svg.call(zoom);

    const link = g
      .append("g")
      .attr("class", "links")
      .attr("stroke", "var(--border-strong, #cbd5e1)")
      .attr("stroke-opacity", 0.8)
      .selectAll("line")
      .data(displayData.links)
      .join("line")
      .attr("stroke-width", (d) => Math.max(1, d.confidence * 2));

    const dragBehavior = d3
      .drag<SVGGElement, GraphNode>()
      .on("start", dragstarted)
      .on("drag", dragged)
      .on("end", dragended);

    const node = g
      .append("g")
      .attr("class", "nodes")
      .selectAll<SVGGElement, GraphNode>("g")
      .data(displayData.nodes)
      .join("g")
      .attr("cursor", "grab")
      .call(dragBehavior);

    node
      .append("circle")
      .attr("r", 16)
      .attr("fill", (d) => TYPE_COLORS[d.type] || "#94a3b8")
      .attr("opacity", 0.2)
      .attr("filter", "blur(4px)");

    node
      .append("circle")
      .attr("r", 12)
      .attr("fill", (d) => TYPE_COLORS[d.type] || "#94a3b8")
      .attr("stroke", "var(--background, #fff)")
      .attr("stroke-width", 2)
      .style("transition", "all 0.2s ease");

    node
      .append("text")
      .text((d) => (d.name.length > 6 ? d.name.slice(0, 6) + "..." : d.name))
      .attr("x", 18)
      .attr("y", 4)
      .attr("font-size", "11px")
      .attr("font-weight", "500")
      .attr("fill", "var(--foreground, #475569)")
      .attr("font-family", "system-ui, -apple-system, sans-serif");

    node
      .append("text")
      .text((d) => TYPE_NAMES[d.type] || d.type)
      .attr("x", 18)
      .attr("y", 16)
      .attr("font-size", "9px")
      .attr("fill", "var(--muted, #94a3b8)")
      .attr("font-family", "system-ui, -apple-system, sans-serif");

    node
      .on("mouseenter", function () {
        d3.select(this)
          .select("circle:last-child")
          .transition()
          .duration(200)
          .attr("r", 16)
          .attr("stroke-width", 3);
      })
      .on("mouseleave", function () {
        d3.select(this)
          .select("circle:last-child")
          .transition()
          .duration(200)
          .attr("r", 12)
          .attr("stroke-width", 2);
      });

    node.on("click", (event, d) => {
      event.stopPropagation();
      onNodeClick?.(d);
    });

    simulation.on("tick", () => {
      link
        .attr("x1", (d) => (d.source as GraphNode).x!)
        .attr("y1", (d) => (d.source as GraphNode).y!)
        .attr("x2", (d) => (d.target as GraphNode).x!)
        .attr("y2", (d) => (d.target as GraphNode).y!);

      node.attr("transform", (d) => `translate(${d.x},${d.y})`);
    });

    const controls = svg
      .append("g")
      .attr("class", "controls")
      .attr("transform", `translate(${width - 50}, 20)`);

    controls
      .append("rect")
      .attr("x", 0)
      .attr("y", 0)
      .attr("width", 32)
      .attr("height", 28)
      .attr("rx", 6)
      .attr("fill", "var(--card, #fff)")
      .attr("stroke", "var(--border, #e2e8f0)")
      .attr("cursor", "pointer")
      .on("click", () => {
        svg.transition().call(zoom.scaleBy, 1.3);
      });

    controls
      .append("text")
      .attr("x", 16)
      .attr("y", 19)
      .attr("text-anchor", "middle")
      .attr("font-size", "16px")
      .attr("font-weight", "bold")
      .attr("fill", "var(--foreground, #475569)")
      .attr("pointer-events", "none")
      .text("+");

    controls
      .append("rect")
      .attr("x", 0)
      .attr("y", 34)
      .attr("width", 32)
      .attr("height", 28)
      .attr("rx", 6)
      .attr("fill", "var(--card, #fff)")
      .attr("stroke", "var(--border, #e2e8f0)")
      .attr("cursor", "pointer")
      .on("click", () => {
        svg.transition().call(zoom.scaleBy, 0.7);
      });

    controls
      .append("text")
      .attr("x", 16)
      .attr("y", 53)
      .attr("text-anchor", "middle")
      .attr("font-size", "16px")
      .attr("font-weight", "bold")
      .attr("fill", "var(--foreground, #475569)")
      .attr("pointer-events", "none")
      .text("−");

    controls
      .append("rect")
      .attr("x", 0)
      .attr("y", 68)
      .attr("width", 32)
      .attr("height", 28)
      .attr("rx", 6)
      .attr("fill", "var(--card, #fff)")
      .attr("stroke", "var(--border, #e2e8f0)")
      .attr("cursor", "pointer")
      .on("click", () => {
        svg.transition().call(zoom.transform, d3.zoomIdentity);
      });

    controls
      .append("text")
      .attr("x", 16)
      .attr("y", 87)
      .attr("text-anchor", "middle")
      .attr("font-size", "12px")
      .attr("font-weight", "bold")
      .attr("fill", "var(--foreground, #475569)")
      .attr("pointer-events", "none")
      .text("⟲");

    function dragstarted(event: d3.D3DragEvent<SVGGElement, GraphNode, GraphNode>) {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      event.subject.fx = event.subject.x;
      event.subject.fy = event.subject.y;
      d3.select(event.sourceEvent.target.closest("g")).attr("cursor", "grabbing");
    }

    function dragged(event: d3.D3DragEvent<SVGGElement, GraphNode, GraphNode>) {
      event.subject.fx = event.x;
      event.subject.fy = event.y;
    }

    function dragended(event: d3.D3DragEvent<SVGGElement, GraphNode, GraphNode>) {
      if (!event.active) simulation.alphaTarget(0);
      event.subject.fx = null;
      event.subject.fy = null;
      d3.select(event.sourceEvent.target.closest("g")).attr("cursor", "grab");
    }

    return () => {
      simulation.stop();
    };
  }, [displayData, height, onNodeClick]);

  return (
    <div style={{ position: "relative" }}>
      {singleNodes.length > 0 && !showSingles && (
        <button
          onClick={() => setShowSingles(true)}
          className="absolute top-3 right-3 z-10 rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs text-[var(--muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--foreground)]"
        >
          显示单一图谱 ({singleNodes.length})
        </button>
      )}
      {showSingles && (
        <button
          onClick={() => setShowSingles(false)}
          className="absolute top-3 right-3 z-10 rounded-md bg-hot px-3 py-1.5 text-xs text-[#231306]"
        >
          返回关联图谱
        </button>
      )}
      <div
        ref={containerRef}
        style={{ width: "100%", height, borderRadius: "12px", overflow: "hidden" }}
      />
    </div>
  );
}

const LEGEND_TYPES = [
  { type: "all", label: "全部", color: "#64748b" },
  ...Object.entries(TYPE_COLORS).map(([type, color]) => ({
    type,
    label: TYPE_NAMES[type],
    color,
  })),
];

export function GraphLegend({
  activeType = "all",
  getHref,
}: {
  activeType?: string;
  getHref?: (type: string) => string;
}) {
  const buildHref =
    getHref ?? ((type: string) => (type === "all" ? "/graph" : `/graph?type=${type}`));

  return (
    <div className="mt-4 flex flex-wrap gap-2 p-3 text-xs text-ink-3">
      {LEGEND_TYPES.map(({ type, label, color }) => (
        <Link
          key={type}
          to={buildHref(type)}
          className={`flex items-center gap-1.5 rounded-control border px-2.5 py-1.5 font-medium transition ${
            activeType === type
              ? "border-accent bg-accent-soft text-ink"
              : "border-line bg-surface text-ink-3 hover:border-line-strong hover:text-ink"
          }`}
        >
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              activeType === type ? "ring-1 ring-ink/40" : ""
            }`}
            style={{ background: color }}
          />
          <span>{label}</span>
        </Link>
      ))}
    </div>
  );
}
