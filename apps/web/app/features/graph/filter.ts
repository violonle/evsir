export interface GraphNode {
  id: string;
  name: string;
  type: string;
  description?: string;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
}

export interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
  relationType: string;
  confidence: number;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

const endpointId = (endpoint: string | GraphNode) => typeof endpoint === "string" ? endpoint : endpoint.id;

/** A type view contains only matching nodes and links whose two endpoints remain in that view. */
export function filterGraphDataByType(data: GraphData, type: string): GraphData {
  if (!type || type === "all") return data;
  const nodes = data.nodes.filter((node) => node.type === type);
  const ids = new Set(nodes.map((node) => node.id));
  const links = data.links.filter((link) => ids.has(endpointId(link.source)) && ids.has(endpointId(link.target)));
  return { nodes, links };
}
