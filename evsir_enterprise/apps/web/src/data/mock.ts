/* 与 C 端主站一致的数据结构（mock），API 对接后替换为真实请求
   分类采用 B 端面向企业的分类体系 */

export const B_CATEGORIES = [
  { key: "vehicle", label: "新车" },
  { key: "supply", label: "供应链" },
  { key: "policy", label: "政策" },
  { key: "tech", label: "技术" },
  { key: "market", label: "市场" },
];

export const CHANNELS = [
  { key: "all", label: "全部" },
  { key: "news", label: "资讯" },
  { key: "x", label: "X" },
  { key: "firstParty", label: "一手" },
];

export interface FeedItem {
  id: string;
  title: string;
  summary: string;
  source: string;
  channel: "news" | "x" | "firstParty";
  category: string;
  score: number;
  reason: string;
  publishedAt: string;
  selected?: boolean;
}

export const FEED: FeedItem[] = [
  {
    id: "1", title: "欧盟拟对中国产电动车反补贴终裁税率微调，11月投票",
    summary: "欧盟委员会向成员国通报了反补贴调查终裁披露的最新税率方案，较初裁小幅下调。终裁投票预计11月初进行，若通过将适用五年。",
    source: "路透", channel: "news", category: "policy", score: 89,
    reason: "出海欧洲最大政策变量落地前夜，直接决定2027年各品牌欧洲价格带。",
    publishedAt: "10-11 09:24", selected: true,
  },
  {
    id: "2", title: "比亚迪大汉EV上市，CLTC续航最高1008公里",
    summary: "全新大汉EV共推出5款车型，售价区间22.98-32.98万元，搭载第二代刀片电池与云辇系统。",
    source: "CarNewsChina", channel: "news", category: "vehicle", score: 88,
    reason: "旗舰轿车换代定义20-30万纯电轿车竞争基准。",
    publishedAt: "10-11 08:15", selected: true,
  },
  {
    id: "3", title: "宁德时代骁遥超级增混电池发布：纯电续航超400km",
    summary: "骁遥电池针对增程/插混车型，纯电续航突破400公里，4C超充10分钟补能280公里。",
    source: "IT之家", channel: "news", category: "tech", score: 87,
    reason: "增程/插混电池代际跃升，抬高混动车型纯电续航基线。",
    publishedAt: "10-11 07:42", selected: true,
  },
  {
    id: "4", title: "小鹏图灵AI芯片流片成功，单颗算力2250TOPS",
    summary: "图灵AI芯片采用7nm工艺，两颗可实现3000TOPS有效算力，将首搭于小鹏下一代车型。",
    source: "量子位", channel: "news", category: "tech", score: 85,
    reason: "新势力自研大算力芯片进入量产前夜。",
    publishedAt: "10-10 21:08",
  },
  {
    id: "5", title: "南亚科再上调DRAM合约价，涨幅最高20%",
    summary: "存储原厂连续两季调涨合约价，车规级DRAM同步上调，座舱芯片与智驾域控BOM成本承压。",
    source: "IT之家", channel: "news", category: "supply", score: 81,
    reason: "存储涨价传导至座舱芯片与智驾域控BOM成本。",
    publishedAt: "10-10 18:33",
  },
  {
    id: "6", title: "特斯拉Optimus量产版开始接受企业预订，定价2-3万美元",
    summary: "马斯克在X上确认Optimus量产版本开放企业预订，首批交付面向工厂与物流场景。",
    source: "X · Elon Musk", channel: "x", category: "market", score: 86,
    reason: "人形机器人商业化提速，打开第二增长曲线叙事。",
    publishedAt: "10-10 16:20", selected: true,
  },
];

export interface HotEntry {
  rank: number;
  title: string;
  heat: number;
  trend: "up" | "down" | "new" | "flat";
  participants: number;
}

export const HOT: HotEntry[] = [
  { rank: 1, title: "欧盟对华电动车反补贴终裁", heat: 9860, trend: "up", participants: 42 },
  { rank: 2, title: "比亚迪大汉EV上市", heat: 8240, trend: "new", participants: 35 },
  { rank: 3, title: "宁德时代骁遥电池发布", heat: 7110, trend: "up", participants: 28 },
  { rank: 4, title: "小鹏图灵AI芯片流片", heat: 5930, trend: "flat", participants: 21 },
  { rank: 5, title: "特斯拉Optimus企业预订", heat: 4870, trend: "down", participants: 18 },
];

export interface Trend {
  slug: string;
  name: string;
  direction: "up" | "down" | "flat" | "new";
  recentCount: number;
  spark: number[];
}

export const TRENDS: Trend[] = [
  { slug: "eu-tariff", name: "欧盟反补贴调查", direction: "up", recentCount: 23, spark: [4, 6, 5, 9, 12, 18, 23] },
  { slug: "solid-battery", name: "固态电池量产", direction: "up", recentCount: 17, spark: [3, 4, 7, 6, 11, 14, 17] },
  { slug: "price-war", name: "价格战", direction: "down", recentCount: 9, spark: [21, 18, 15, 14, 12, 10, 9] },
  { slug: "robotaxi", name: "Robotaxi 落地", direction: "new", recentCount: 12, spark: [0, 1, 2, 5, 8, 10, 12] },
  { slug: "oversea", name: "车企出海", direction: "flat", recentCount: 15, spark: [13, 15, 14, 16, 15, 14, 15] },
];

export interface WatchItem {
  id: string;
  name: string;
  type: "company" | "topic" | "keyword";
  updates: number;
}

export const WATCHLIST: WatchItem[] = [
  { id: "w1", name: "比亚迪", type: "company", updates: 6 },
  { id: "w2", name: "宁德时代", type: "company", updates: 4 },
  { id: "w3", name: "固态电池", type: "keyword", updates: 3 },
  { id: "w4", name: "欧盟政策", type: "topic", updates: 5 },
];

export const WATCH_TYPE_LABEL = { company: "公司", topic: "话题", keyword: "关键词" } as const;

/* 新闻脉络：每个节点带源新闻链接 */
export interface ThreadNode {
  date: string;
  title: string;
  source: string;
  sourceUrl: string;
  summary: string;
}

export interface Thread {
  slug: string;
  name: string;
  group: "company" | "field" | "genre";
  description: string;
  itemCount: number;
  nodes: ThreadNode[];
}

export const THREAD_GROUP_LABEL = { company: "公司 / 品牌", field: "技术", genre: "事件" } as const;

export const THREADS: Thread[] = [
  {
    slug: "eu-anti-subsidy", name: "欧盟对华电动车反补贴调查", group: "genre",
    description: "围绕欧盟对中国产电动车反补贴调查的时间线，追踪税率变化与车企应对。",
    itemCount: 48,
    nodes: [
      { date: "2026-10-11", title: "终裁税率微调，11月投票", source: "路透", sourceUrl: "#", summary: "终裁披露税率较初裁小幅下调，投票预计11月初进行。" },
      { date: "2025-07-18", title: "终裁投票推迟至秋季", source: "财联社", sourceUrl: "#", summary: "欧盟委员会宣布终裁投票推迟，给予成员国更多磋商时间。" },
      { date: "2024-10-30", title: "初裁加征反补贴税", source: "新华社", sourceUrl: "#", summary: "欧盟对中国产电动车加征最高35.3%的反补贴税，为期五年。" },
    ],
  },
  {
    slug: "byd-han", name: "比亚迪大汉系列换代", group: "company",
    description: "比亚迪旗舰轿车大汉EV换代全过程追踪。",
    itemCount: 21,
    nodes: [
      { date: "2026-10-11", title: "大汉EV正式上市，22.98万起", source: "CarNewsChina", sourceUrl: "#", summary: "CLTC续航最高1008公里，搭载第二代刀片电池。" },
      { date: "2026-09-20", title: "工信部申报图曝光", source: "IT之家", sourceUrl: "#", summary: "新车申报信息显示车身尺寸与动力参数。" },
      { date: "2026-06-08", title: "测试谍照首次曝光", source: "汽车之家", sourceUrl: "#", summary: "重度伪装测试车现身，轮廓变化明显。" },
    ],
  },
];

/* 报告归档 */
export interface ReportIssue {
  key: string;
  title: string;
  date: string;
  metrics: { value: string; unit: string }[];
  lead: string;
  sections: { name: string; stories: { source: string; title: string; summary: string }[] }[];
}

export const REPORT_INDEX: Record<string, { key: string; title: string }[]> = {
  daily: [
    { key: "2026-10-11", title: "欧盟反补贴终裁前瞻 · 大汉EV上市" },
    { key: "2026-10-10", title: "图灵芯片流片 · 存储涨价传导" },
    { key: "2026-10-09", title: "9月销量快报 · 固态电池新进展" },
  ],
  weekly: [
    { key: "2026-W41", title: "第41周 · 出海政策专题" },
    { key: "2026-W40", title: "第40周 · 固态电池专题" },
  ],
  monthly: [
    { key: "2026-09", title: "9月 · 销量全景与Q4展望" },
    { key: "2026-08", title: "8月 · 价格战复盘" },
  ],
};

export const CURRENT_REPORT: ReportIssue = {
  key: "2026-10-11",
  title: "新能源汽车日报",
  date: "2026年10月11日 星期六",
  metrics: [
    { value: "23", unit: "精选" },
    { value: "12", unit: "趋势信号" },
    { value: "5", unit: "热点话题" },
  ],
  lead: "欧盟反补贴终裁进入最后倒计时，税率微调方案已通报成员国。与此同时，比亚迪大汉EV以1008公里续航上市，宁德时代骁遥电池将增混纯电续航推高至400公里——产品与技术端的军备竞赛，正在对冲政策端的不确定性。",
  sections: [
    {
      name: "今日要闻",
      stories: [
        { source: "路透", title: "欧盟拟对中国产电动车反补贴终裁税率微调，11月投票", summary: "终裁披露税率较初裁小幅下调，若投票通过将适用五年，直接决定2027年各品牌欧洲价格带。" },
        { source: "CarNewsChina", title: "比亚迪大汉EV上市，CLTC续航最高1008公里", summary: "22.98-32.98万元，搭载第二代刀片电池与云辇系统，定义20-30万纯电轿车竞争基准。" },
      ],
    },
    {
      name: "技术与供应链",
      stories: [
        { source: "IT之家", title: "宁德时代骁遥超级增混电池发布", summary: "纯电续航超400km，4C超充10分钟补能280公里，抬高混动车型纯电续航基线。" },
        { source: "量子位", title: "小鹏图灵AI芯片流片成功", summary: "单颗算力2250TOPS，新势力自研大算力芯片进入量产前夜。" },
      ],
    },
  ],
};
