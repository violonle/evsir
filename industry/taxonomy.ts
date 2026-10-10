// 电仕 EVSir taxonomy. Category keys are used in URLs, storage, reports and API responses.

export const CATEGORIES = [
  { key: "industry_economy", label: "产业产经", section: "产业与市场", guide: "产业政策、市场、销量、财报、投融资与供应链" },
  { key: "vehicle_news", label: "车型资讯", section: "车型与企业", guide: "新车发布、车型更新、价格、交付与车企产品动态" },
  { key: "smart_driving_cabin", label: "智驾/智舱", section: "智能汽车", guide: "自动驾驶、辅助驾驶、智能座舱、车载芯片与软件" },
  { key: "powertrain_chassis", label: "三电/底盘", section: "电动化与底盘", guide: "电池、电机、电控、充换电、热管理与底盘技术" },
  { key: "digital_it", label: "数码/IT", section: "数码与科技", guide: "消费电子、软件、互联网、云计算与企业 IT" },
  { key: "ai", label: "AI", section: "AI 与算力", guide: "大模型、生成式 AI、智能体、算力与 AI 应用" },
] as const;

export const ITEM_TYPES = [
  "vehicle_launch",
  "technology_update",
  "industry_event",
  "policy_or_recall",
  "research_report",
  "opinion_analysis",
  "tutorial_explainer",
] as const;

export const CATEGORY_TAGS = [
  "产业产经",
  "车型资讯",
  "智驾/智舱",
  "三电/底盘",
  "数码/IT",
  "AI",
  "其他",
] as const;

export const TOPIC_TAGS = [
  "新车发布",
  "销量交付",
  "新能源汽车",
  "纯电动",
  "插电混动",
  "增程式",
  "比亚迪刀片电池",
  "智能驾驶",
  "辅助驾驶",
  "自动驾驶",
  "端到端智驾",
  "城市领航",
  "智能座舱",
  "动力电池",
  "固态电池",
  "换电网络",
  "快充",
  "电驱",
  "底盘",
  "车规芯片",
  "供应链",
  "汽车出海",
  "汽车制造",
  "产业政策",
  "智能网联",
  "国产操作系统",
  "消费电子",
  "软件",
  "云计算",
  "互联网",
  "AI",
  "大模型",
  "国产芯片",
  "算力",
  "机器人",
] as const;

/** Canonical subjects used by topic pages, structure extraction and identity checks. */
export const ENTITIES: Record<string, { name: string; displayTag: string | null; aliases: string[] }> = {
  byd: { name: "比亚迪", displayTag: "比亚迪", aliases: ["比亚迪", "BYD"] },
  geely: { name: "吉利汽车", displayTag: "吉利汽车", aliases: ["吉利汽车", "吉利", "Geely"] },
  changan: { name: "长安汽车", displayTag: "长安汽车", aliases: ["长安汽车", "长安", "Changan"] },
  saic: { name: "上汽集团", displayTag: "上汽集团", aliases: ["上汽集团", "上汽", "SAIC"] },
  gac: { name: "广汽集团", displayTag: "广汽集团", aliases: ["广汽集团", "广汽", "GAC"] },
  faw: { name: "中国一汽", displayTag: "中国一汽", aliases: ["中国一汽", "一汽", "FAW"] },
  dongfeng: { name: "东风汽车", displayTag: "东风汽车", aliases: ["东风汽车", "东风", "Dongfeng"] },
  chery: { name: "奇瑞汽车", displayTag: "奇瑞汽车", aliases: ["奇瑞汽车", "奇瑞", "Chery"] },
  "great-wall": { name: "长城汽车", displayTag: "长城汽车", aliases: ["长城汽车", "长城", "GWM", "Great Wall"] },
  nio: { name: "蔚来", displayTag: "蔚来", aliases: ["蔚来", "NIO"] },
  xpeng: { name: "小鹏汽车", displayTag: "小鹏汽车", aliases: ["小鹏汽车", "小鹏", "XPeng"] },
  "li-auto": { name: "理想汽车", displayTag: "理想汽车", aliases: ["理想汽车", "理想", "Li Auto"] },
  leapmotor: { name: "零跑汽车", displayTag: "零跑汽车", aliases: ["零跑汽车", "零跑", "Leapmotor"] },
  neta: { name: "哪吒汽车", displayTag: "哪吒汽车", aliases: ["哪吒汽车", "Neta"] },
  zeekr: { name: "极氪", displayTag: "极氪", aliases: ["极氪", "Zeekr"] },
  aito: { name: "问界", displayTag: "问界", aliases: ["问界", "AITO"] },
  luxeed: { name: "智界", displayTag: "智界", aliases: ["智界", "Luxeed"] },
  "harmony-intelligent-mobility": { name: "鸿蒙智行", displayTag: "鸿蒙智行", aliases: ["鸿蒙智行", "HIMA"] },
  "xiaomi-auto": { name: "小米汽车", displayTag: "小米汽车", aliases: ["小米汽车", "Xiaomi Auto"] },
  huawei: { name: "华为", displayTag: "华为", aliases: ["华为", "Huawei"] },
  catl: { name: "宁德时代", displayTag: "宁德时代", aliases: ["宁德时代", "CATL"] },
  "eve-energy": { name: "亿纬锂能", displayTag: "亿纬锂能", aliases: ["亿纬锂能", "EVE Energy"] },
  "horizon-robotics": { name: "地平线", displayTag: "地平线", aliases: ["地平线", "Horizon Robotics"] },
  haomo: { name: "毫末智行", displayTag: "毫末智行", aliases: ["毫末智行", "毫末"] },
  smic: { name: "中芯国际", displayTag: "中芯国际", aliases: ["中芯国际", "SMIC"] },
  cambricon: { name: "寒武纪", displayTag: "寒武纪", aliases: ["寒武纪", "Cambricon"] },
  tesla: { name: "特斯拉", displayTag: "特斯拉", aliases: ["特斯拉", "Tesla"] },
  volkswagen: { name: "大众汽车", displayTag: "大众汽车", aliases: ["大众汽车", "大众", "Volkswagen", "VW"] },
  toyota: { name: "丰田汽车", displayTag: "丰田汽车", aliases: ["丰田汽车", "丰田", "Toyota"] },
  bmw: { name: "宝马", displayTag: "宝马", aliases: ["宝马", "BMW"] },
  mercedes: { name: "梅赛德斯-奔驰", displayTag: "奔驰", aliases: ["梅赛德斯-奔驰", "奔驰", "Mercedes-Benz", "Mercedes"] },
  ford: { name: "福特汽车", displayTag: "福特汽车", aliases: ["福特汽车", "福特", "Ford"] },
  gm: { name: "通用汽车", displayTag: "通用汽车", aliases: ["通用汽车", "General Motors"] },
  hyundai: { name: "现代汽车", displayTag: "现代汽车", aliases: ["现代汽车", "Hyundai"] },
  kia: { name: "起亚汽车", displayTag: "起亚汽车", aliases: ["起亚汽车", "起亚", "Kia"] },
  rivian: { name: "Rivian", displayTag: "Rivian", aliases: ["Rivian"] },
  lucid: { name: "Lucid Motors", displayTag: "Lucid", aliases: ["Lucid Motors", "Lucid"] },
  deepseek: { name: "DeepSeek", displayTag: "DeepSeek", aliases: ["DeepSeek", "深度求索"] },
  doubao: { name: "豆包", displayTag: "豆包", aliases: ["豆包", "Doubao"] },
  "tongyi-qianwen": { name: "通义千问", displayTag: "通义千问", aliases: ["通义千问", "通义", "Qwen"] },
  "baidu-ernie": { name: "百度文心", displayTag: "百度文心", aliases: ["百度文心", "文心", "Baidu ERNIE"] },
  "zhipu-glm": { name: "智谱 GLM", displayTag: "智谱 GLM", aliases: ["智谱", "智谱 GLM", "Zhipu", "GLM"] },
};

export const TAG_SYNONYMS: Readonly<Record<string, string>> = {
  新能源车: "新能源汽车",
  电动车: "新能源汽车",
  电动汽车: "新能源汽车",
  新能源汽车: "新能源汽车",
  新车: "新车发布",
  新车型: "新车发布",
  智驾: "智能驾驶",
  辅助驾驶: "辅助驾驶",
  自动驾驶: "自动驾驶",
  智舱: "智能座舱",
  座舱: "智能座舱",
  电池: "动力电池",
  固态: "固态电池",
  换电: "换电网络",
  充电: "快充",
  政策: "产业政策",
  监管: "产业政策",
  融资: "产业产经",
  并购: "产业产经",
  车企出海: "汽车出海",
  端到端: "端到端智驾",
  大模型: "大模型",
  AI: "AI",
  ai: "AI",
};

export const CATEGORY_BY_ITEM_TYPE: Readonly<Record<string, string>> = {
  vehicle_launch: "车型资讯",
  technology_update: "智驾/智舱",
  industry_event: "产业产经",
  policy_or_recall: "产业产经",
  research_report: "数码/IT",
  opinion_analysis: "产业产经",
  tutorial_explainer: "数码/IT",
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function identityPattern(alias: string): RegExp {
  const escaped = escapeRegExp(alias);
  const source = /^[\x00-\x7F]+$/.test(alias) ? `\\b${escaped}\\b` : escaped;
  return new RegExp(source, "i");
}

export const IDENTITY_LEXICON: ReadonlyArray<{ id: string; name: string; patterns: RegExp[] }> = Object.entries(ENTITIES).map(
  ([id, entity]) => ({ id, name: entity.name, patterns: entity.aliases.map(identityPattern) }),
);

/** No configured source is an automaker's own site; source-specific domains can be added in admin. */
export const PUBLISHER_DOMAINS: ReadonlyArray<{ entityId: string; domains: readonly string[] }> = [];

/** No publisher-specific aliases are needed for the current curated source pack. */
export const IDENTITY_CONTEXT_ALIASES: ReadonlyArray<{ entityId: string; pattern: RegExp }> = [];
