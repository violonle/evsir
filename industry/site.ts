// 站点身份和读者看得到的文案。换成你的行业时，先改这个文件。
// 网页和后端都读它；改完重新构建（docker compose up --build）即可生效。
// 域名不在这里：部署时用环境变量 SITE_URL 设置。

export const SITE = {
  /** 站名：导航、页面标题、分享图、RSS、MCP、后台都用它。 */
  name: "电仕 EVSir",
  /**
   * 行业词：拼进默认说法里，比如“汽车日报”“汽车动态”。
   */
  subject: "汽车",
  /** 首页的完整标题（浏览器标签、搜索结果）。 */
  homeTitle: "EVSir·电仕汽车情报分析平台",
  /** 一句话介绍：搜索引擎、分享卡片、RSS、llms.txt 会用。 */
  description: "持续追踪汽车产业、车型、智能驾驶、动力电池与科技动态，聚合同一事件的多方报道，提供每日精选与行业趋势。",
  /** 首页左上角和侧边栏下面的一行小字。 */
  tagline: "从热点中发掘新能源科技的信号",
  /** 界面语言（HTML lang、og:locale）。 */
  locale: "zh-CN",
  /** 默认域名，只在没设置 SITE_URL 时使用。 */
  defaultUrl: "http://localhost:3000",
  /**
   * MCP 工具名的前缀（小写字母、数字、下划线），工具会叫 evsir_get_latest、evsir_search……
   * 已经有人接入后就不要再改。
   */
  mcpPrefix: "evsir",
  /** 对外联系邮箱（选填）：使用规则、llms.txt、响应头里会写。 */
  contactEmail: null as string | null,
  /** 页脚的一行小字（选填）。 */
  footerNote: "从热点中发掘新能源科技的信号",
  /** 中国大陆网站的 ICP 备案号（选填），填了就显示在页脚并链接到工信部备案系统。 */
  icp: null as string | null,
  /** 结构化数据里的网站运营者（搜索引擎用）。 */
  organization: {
    name: "电仕 EVSir",
    /** 创始人（选填）：{ name, url, description }。 */
    founder: null as null | { name: string; url?: string; description?: string },
  },
  /** 抓取信源时报上的名字（User-Agent 里用），不要冒用别的站。 */
  crawlerName: "EVSirBot",
} as const;

/** 关于页的文案。数字（信源数、收录数、精选数、日报期数）来自站内实时统计，不用写在这里。 */
export const ABOUT = {
  kicker: `关于 ${SITE.name}`,
  /** 大标题：第一行正常颜色，第二行强调色。 */
  headline: ["汽车与科技每天都有新动静，", "值得看的，只有几条。"] as [string, string],
  /** 标题下面的一段话。{sources} 会换成实时的信源数。 */
  lead: `${SITE.name} 持续追踪 {sources} 个汽车与科技信源：抓取、归并、双重评分和精选，每天早上 8 点发布日报。无需注册即可浏览。`,
  /** 信源河动画下面的四个环节。 */
  steps: {
    collect: "追踪汽车媒体、企业动态、科技资讯和行业订阅源，按各信源的更新频率采集。",
    store: "保存原文线索并识别重复报道；同一事件的多方信息归到一起，便于查看进展和热度。",
    select: "先判断内容是否与汽车及新能源科技相关，再按信源级别进行双重评分，生成中文标题、摘要和阅读理由。",
    publish: "每天 08:00 发布日报，周一发布周报，每月 1 日发布月报，并通过网页、RSS、API 与 MCP 提供内容。",
  },
  /**
   * 作者块（选填），null 就不显示。
   * avatarSourceId：一个 X 账号信源的 id，头像取它的（选填）。
   * 二维码在后台“设置”里上传，或者放进 industry/brand/contact/；没有二维码就不显示那张卡片。
   */
  maker: null as null | {
    name: string;
    greeting: string[];
    avatarSourceId?: string | null;
    wechat?: { title: string; note: string };
    feishu?: { title: string; note: string };
  },
  /** 页面底部的版权与下架说明（结尾会接“反馈页”的链接）。 */
  copyright: `${SITE.name} 是聚合摘要和阅读索引，原文版权归各来源所有。如果你是来源方，希望更正、下架或调整展示方式，可以通过`,
} as const;

/** Industry word and following noun: add a space for English, none for Chinese. */
export function withSubject(noun: string): string {
  return /[A-Za-z0-9]$/.test(SITE.subject) ? `${SITE.subject} ${noun}` : `${SITE.subject}${noun}`;
}
