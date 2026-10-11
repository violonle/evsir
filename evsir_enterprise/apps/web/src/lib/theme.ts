/* B端统一主题色板（JS 侧）：与 index.css 的 CSS 变量同源
   ECharts / d3 等 JS 驱动的图表统一从这里取色，禁止硬编码 hex */

export const theme = {
  bg: "#faf9f6",
  bgSunk: "#f3f3ef",
  surface: "#ffffff",
  ink: "#202a30",
  ink2: "#303c42",
  ink3: "#59656b",
  ink4: "#657176",
  line: "#dfe4e1",
  lineStrong: "#d1d9d5",
  lineSoft: "#e9ede9",
  accent: "#176b75",
  accentInk: "#145f68",
  hot: "#b3402a",
  amber: "#b8873a",
  ok: "#2f7d5c",
} as const;

/* 图谱节点类型配色：B端色系内的 5 色区分（替代 C 端的蓝/紫/橙/粉） */
export const GRAPH_TYPE_COLORS: Record<string, string> = {
  company: theme.ink,      // 公司：墨
  product: theme.accent,   // 产品：teal
  technology: theme.ok,    // 技术：青绿
  person: theme.amber,     // 人物：赭
  event: theme.hot,        // 事件：绛红
};

/* ECharts 通用配色序列 */
export const CHART_SERIES = [
  theme.accent,
  theme.amber,
  theme.ok,
  theme.hot,
  theme.ink3,
  theme.ink4,
] as const;
