/* 与 C 端主站一致的数据结构（mock），API 对接后替换为真实请求 */

export const CATEGORIES = [
  { key: "industry_economy", label: "产业产经" },
  { key: "vehicle_news", label: "车型资讯" },
  { key: "smart_driving_cabin", label: "智驾/智舱" },
  { key: "powertrain_chassis", label: "三电/底盘" },
  { key: "digital_it", label: "数码/IT" },
  { key: "ai", label: "AI" },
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
    source: "路透", channel: "news", category: "industry_economy", score: 89,
    reason: "出海欧洲最大政策变量落地前夜，直接决定2027年各品牌欧洲价格带。",
    publishedAt: "10-11 09:24", selected: true,
  },
  {
    id: "2", title: "比亚迪大汉EV上市，CLTC续航最高1008公里",
    summary: "全新大汉EV共推出5款车型，售价区间22.98-32.98万元，搭载第二代刀片电池与云辇系统。",
    source: "CarNewsChina", channel: "news", category: "vehicle_news", score: 88,
    reason: "旗舰轿车换代定义20-30万纯电轿车竞争基准。",
    publishedAt: "10-11 08:15", selected: true,
  },
  {
    id: "3", title: "宁德时代骁遥超级增混电池发布：纯电续航超400km",
    summary: "骁遥电池针对增程/插混车型，纯电续航突破400公里，4C超充10分钟补能280公里。",
    source: "IT之家", channel: "news", category: "powertrain_chassis", score: 87,
    reason: "增程/插混电池代际跃升，抬高混动车型纯电续航基线。",
    publishedAt: "10-11 07:42", selected: true,
  },
  {
    id: "4", title: "小鹏图灵AI芯片流片成功，单颗算力2250TOPS",
    summary: "图灵AI芯片采用7nm工艺，两颗可实现3000TOPS有效算力，将首搭于小鹏下一代车型。",
    source: "量子位", channel: "news", category: "smart_driving_cabin", score: 85,
    reason: "新势力自研大算力芯片进入量产前夜。",
    publishedAt: "10-10 21:08",
  },
  {
    id: "5", title: "南亚科再上调DRAM合约价，涨幅最高20%",
    summary: "存储原厂连续两季调涨合约价，车规级DRAM同步上调，座舱芯片与智驾域控BOM成本承压。",
    source: "IT之家", channel: "news", category: "digital_it", score: 81,
    reason: "存储涨价传导至座舱芯片与智驾域控BOM成本。",
    publishedAt: "10-10 18:33",
  },
  {
    id: "6", title: "特斯拉Optimus量产版开始接受企业预订，定价2-3万美元",
    summary: "马斯克在X上确认Optimus量产版本开放企业预订，首批交付面向工厂与物流场景。",
    source: "X · Elon Musk", channel: "x", category: "ai", score: 86,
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
