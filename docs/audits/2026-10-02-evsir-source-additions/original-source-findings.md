# 原 EVSir 信息源差集核查

核查日期：2026-10-02  
范围：只读检查原 EVSir 项目的信源代码、种子、迁移、早期来源清单，与 EVSir 2.0 `industry/sources.json` 和本机数据库 `sources` 表对照。未改配置、数据库或运行服务。

## 结论

原 EVSir 当前代码中的 26 条 `CURATED_SOURCES` 已全部出现在 EVSir 2.0 清单及本机数据库中；因此这 26 条没有可以直接再添加的缺口。两边来源 ID 体系不同：原 EVSir 的 `Source.id` 是数据库生成的 UUID，种子按唯一 `rssUrl` upsert；EVSir 2.0 使用 `evsir-source-001` 至 `evsir-source-026`。原 EVSir 的静态清单没有可供迁移的稳定业务 ID。

仍找到一些**历史清单中的新增候选**：早期 `PHASE_02.md` 记录了 20 条初始 RSS 源，其中 Tesla Blog、Nvidia Blog、SemiAnalysis、IEEE Spectrum 等未出现在 EVSir 2.0。该文档只有名称、RSS URL、国家，没有逐源分类、调度间隔或数据库 ID；下表中这些字段明确标记为“未记载”，推荐分类是按来源主题推断。另有迁移文件提到 `Teslarati` 曾归入汽车组，但当前原项目静态清单、迁移及可访问文件中没有其 RSS URL、采集类型、频率或运行记录；不能据此拼造源配置。

## 当前原项目 26 条清单与 EVSir 2.0 对照

原项目字段来源为 `src/lib/domestic-content.ts`（第 31–352 行），种子按 RSS URL upsert（`prisma/seed.ts` 第 9–30 行）。EVSir 2.0 清单在 `industry/sources.json`；只读查询本机 `evsir2_local_20260929.sources` 得到 26 条记录，ID、名称均对应清单中的 001–026，全部启用。

| 原项目 ID | 原项目名称 | 原采集方式与地址/路由 | 原分类 / 组 | 原间隔 | EVSir 2.0 | 对照说明 |
|---|---|---|---|---:|---|---|
| 数据库 UUID，无静态 ID | 电动邦 | RSSHub `/diandong/news` | `vehicle_news` / automotive | 15 分钟 | `evsir-source-001`，已有 | 路由相同；2.0 将源标为 `rss`，由 RSSHub URL 提供 feed |
| 数据库 UUID，无静态 ID | 人民日报汽车 | RSS `https://www.people.com.cn/rss/auto.xml` | `vehicle_news` / automotive | 15 分钟 | `evsir-source-002`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | 汽车之家 | RSSHub `/autohome/news` | `vehicle_news` / automotive | 15 分钟 | `evsir-source-003`，已有 | 2.0 使用官网 `web_list`，采集入口/方式不同 |
| 数据库 UUID，无静态 ID | 懂车帝 | RSSHub `/dongchedi/news` | `vehicle_news` / automotive | 15 分钟 | `evsir-source-004`，已有 | 路由相同 |
| 数据库 UUID，无静态 ID | 第一电动网 | RSSHub `/d1ev/news` | `vehicle_news` / automotive | 15 分钟 | `evsir-source-005`，已有 | 2.0 使用官网 `web_list`，采集入口/方式不同 |
| 数据库 UUID，无静态 ID | 盖世汽车 | RSSHub `/gasgoo` | `vehicle_news` / automotive | 15 分钟 | `evsir-source-006`，已有 | 2.0 使用官方 RSS URL，采集入口不同 |
| 数据库 UUID，无静态 ID | CnEVPost | RSS `https://cnevpost.com/feed/` | `vehicle_news` / automotive | 20 分钟 | `evsir-source-007`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | CnEVPost 动力电池 | RSS `https://cnevpost.com/battery/feed` | `powertrain_chassis` / automotive | 20 分钟 | `evsir-source-008`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | CarNewsChina 新能源 | RSS `/category/electric-vehicles/feed/` | `vehicle_news` / automotive | 20 分钟 | `evsir-source-009`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | CarNewsChina 传统汽车 | RSS `/category/internal-combustion-engine-vehicles/feed/` | `vehicle_news` / automotive | 30 分钟 | `evsir-source-010`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | Electrek | RSS `https://electrek.co/feed/` | `vehicle_news` / automotive | 45 分钟 | `evsir-source-011`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | InsideEVs | RSS `https://insideevs.com/feed/` | `vehicle_news` / automotive | 45 分钟 | `evsir-source-012`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | Motor1 新能源 | RSS `/rss/category/green/` | `vehicle_news` / automotive | 45 分钟 | `evsir-source-013`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | Motor1 自动驾驶 | RSS `/rss/category/autonomous-cars/` | `smart_driving_cabin` / automotive | 45 分钟 | `evsir-source-014`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | Motor1 汽车财经 | RSS `/rss/category/corporate-financial/` | `vehicle_news` / automotive | 45 分钟 | `evsir-source-015`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | Motor1 产业制造 | RSS `/rss/category/manufacturing-production/` | `vehicle_news` / automotive | 45 分钟 | `evsir-source-016`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | Motor1 厂商发布 | RSS `/rss/category/official/` | `vehicle_news` / automotive | 45 分钟 | `evsir-source-017`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | Motor1 新车评测 | RSS `/rss/category/car-reviews/` | `vehicle_news` / automotive | 45 分钟 | `evsir-source-018`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | CleanTechnica 电动汽车 | RSS `/category/electric-vehicles/feed/` | `vehicle_news` / automotive | 45 分钟 | `evsir-source-019`，已有 | 与历史初始清单的 CleanTechnica 全站 feed 不同，见候选表 |
| 数据库 UUID，无静态 ID | IT之家 | RSS `https://www.ithome.com/rss/` | `digital_it` / technology | 30 分钟 | `evsir-source-020`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | 极客公园 | RSS `https://www.geekpark.net/rss` | `digital_it` / technology | 30 分钟 | `evsir-source-021`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | 量子位 | RSS `https://www.qbitai.com/feed` | `ai` / technology | 30 分钟 | `evsir-source-022`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | 雷峰网 | RSS `https://www.leiphone.com/feed` | `ai` / technology | 30 分钟 | `evsir-source-023`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | 少数派 | RSS `https://sspai.com/feed` | `digital_it` / technology | 45 分钟 | `evsir-source-024`，已有 | 同一 feed |
| 数据库 UUID，无静态 ID | MIT Technology Review | RSS `https://www.technologyreview.com/feed/` | `ai` / technology | 45 分钟 | `evsir-source-025`，已有 | 同一 feed，别名有轻微差异 |
| 数据库 UUID，无静态 ID | TechCrunch | RSS `https://techcrunch.com/feed/` | `digital_it` / technology | 45 分钟 | `evsir-source-026`，已有 | 同一 feed |

本机数据库中的间隔与静态 pack 不完全相同：当前 26 条里 25 条为 60 分钟，IT之家为 25 分钟；静态清单的 15–45 分钟间隔没有覆盖这些管理员运行时调整。seed 对已存在 ID 使用 `ON CONFLICT (id) DO NOTHING`，不会将静态 interval 覆盖回数据库值（`scripts/seed.ts` 第 48–67 行）。

## 可从原项目历史清单识别的缺失候选

来源是原项目 `phases/PHASE_02.md` 第 84–107 行的“Sources (initial 20)”表。此表是早期初始源目录，不是当前 26 条 `CURATED_SOURCES` 的逐源配置：没有 Source ID、类别和间隔。下表只列与汽车、新能源、AI/芯片/工程技术可能相关且 EVSir 2.0 未精确收录的候选；“建议分类”是推断，不是旧数据原值。

| 候选 | 原文 RSS 地址 | 原文已有 ID | 原采集方式 | 原分类 / 频率 | 2.0 当前情况 | 建议 |
|---|---|---|---|---|---|---|
| Tesla Blog | `https://www.tesla.com/blog/feed` | 未记载；不是 `CURATED_SOURCES` 固定项 | RSS | 未记载；分类推断为 `vehicle_news` / automotive | 未收录 | **优先候选**：车企一手发布，补充原有媒体源；添加前验证 feed 当前响应和更新节奏 |
| Nvidia Blog | `https://blogs.nvidia.com/feed/` | 未记载 | RSS | 未记载；分类推断为 `ai` 或 `digital_it` / technology | 未收录 | 可作为 AI 芯片、自动驾驶计算平台的一手来源；需控制其泛科技内容比例 |
| SemiAnalysis | `https://semianalysis.com/feed/` | 未记载 | RSS | 未记载；分类推断为 `digital_it` / technology | 未收录 | 可补芯片、算力和供应链分析；来源内容面较广，建议低频并依赖既有汽车相关性筛选 |
| IEEE Spectrum | `https://spectrum.ieee.org/feeds/feed.rss` | 未记载 | RSS | 未记载；分类推断为 `digital_it` / technology | 未收录 | 工程、机器人、能源技术的潜在补充；需先验证 RSS 可用性及汽车相关占比 |
| OpenAI Blog | `https://openai.com/blog/rss.xml` | 未记载 | RSS | 未记载；分类推断为 `ai` / technology | 未收录 | AI 一手来源，但汽车直接相关度不稳定；作为扩展源而非首批核心源 |
| Anthropic News | `https://www.anthropic.com/rss.xml` | 未记载 | RSS | 未记载；分类推断为 `ai` / technology | 未收录 | 同上，适合关注重大模型/企业动态，需控制非汽车内容 |
| 36Kr | `https://36kr.com/feed` | 未记载 | RSS | 未记载；分类推断为 `industry_economy` 或 `digital_it` | 未收录 | 中文商业与科技信源，汽车报道潜在较多但全站源较泛；应先核实 feed 仍可解析和汽车占比 |
| AI News | `https://www.artificialintelligence-news.com/feed/` | 未记载 | RSS | 未记载；分类推断为 `ai` / technology | 未收录 | 主题与现有 AI 媒体部分重叠，属于低优先级扩展源 |
| CleanTechnica（全站） | `https://cleantechnica.com/feed/` | 未记载 | RSS | 未记载；分类推断为 energy/climate-tech；目标端无一对一类别 | **部分覆盖**：`evsir-source-019` 已有该站 EV 分类 feed，不是全站 feed | 只有需要太阳能、储能、电网等新能源议题时再考虑；全站源会与现有 EV feed 重叠并扩大非汽车内容 |
| The Verge | `https://www.theverge.com/rss/index.xml` | 未记载 | RSS | 未记载；分类推断为 `digital_it` / technology | 未收录 | 泛科技源，汽车信号占比不确定；不建议首批直接启用 |
| Ars Technica | `https://feeds.arstechnica.com/arstechnica/index` | 未记载 | RSS | 未记载；分类推断为 `digital_it` / technology | 未收录 | 泛科技/科学源，作为补充而非汽车核心 |
| Reuters Tech | `https://www.reuters.com/arc/outboundfeeds/rss/` | 未记载 | RSS | 未记载；分类推断为 `digital_it` / technology | 未收录 | 高价值但跨科技主题广；应先核实 feed 可访问性与授权/抓取稳定性 |
| Bloomberg Tech | `https://feeds.bloomberg.com/technology/news.rss` | 未记载 | RSS | 未记载；分类推断为 `industry_economy` / technology | 未收录 | 泛科技财经，可能重复覆盖，低优先级 |
| Wired | `https://www.wired.com/feed/rss` | 未记载 | RSS | 未记载；分类推断为 `digital_it` / technology | 未收录 | 泛科技报道，汽车占比不明，低优先级 |
| Hacker News (Best) | `https://hnrss.org/best` | 未记载 | RSS 聚合 | 未记载；分类推断为 `digital_it` / technology | 未收录 | 社区聚合源噪声和重复链接风险高，不建议作为汽车新闻源 |
| SpaceNews | `https://spacenews.com/feed/` | 未记载 | RSS | 未记载；分类推断为 `digital_it` / technology | 未收录 | 与当前汽车/新能源主题较远，不建议纳入首批 |
| Nature | `https://www.nature.com/nature.rss` | 未记载 | RSS | 未记载；分类推断为 technology / research | 未收录 | 综合科研源，范围过宽，不建议直接接入汽车情报池 |

未列入候选表的历史清单源：TechCrunch、MIT Technology Review 已在 2.0 精确收录；Electrek 已在 2.0 精确收录。历史初始表合计 20 项；表中其余 17 项已按“已收录、部分覆盖、候选或不建议”逐一对照。

## 另一个旧汽车来源线索：Teslarati

原项目迁移文件 `prisma/migrations/20260808030000_add_editorial_group/migration.sql` 第 6–12 行把名为 `Teslarati` 的既有来源归入 `automotive`，表明旧数据库曾有这条 source 记录。可访问的原项目代码、早期 20 源文档及清单中均未找到该来源 URL、kind、单源间隔或 ID；当前 `CURATED_SOURCES` 和 EVSir 2.0 也均未收录它。由于旧 `.env` 指向 Docker 内部主机 `postgres`，当前没有对应 EVSir Postgres 容器或卷，无法只读恢复其历史数据库行。因此该条应视为**待补证线索**，不能直接创建 URL 猜测源。

## 本地来源对账和边界

- `industry/sources.json`：26 条，ID 连续为 001–026。
- 本机数据库：只读查询同一台机器的 `evsir2_local_20260929.sources`，26 条，均与清单 ID/名称对应、全部启用；无静态配置之外的额外 runtime source。
- 入口差异：汽车之家、第一电动网在原项目用 RSSHub，2.0 已改为官网 `web_list`；盖世汽车从 RSSHub 改用官方 RSS API；电动邦和懂车帝仍以 RSSHub 路由为基础。比较“是否已有”按媒体+主题及采集入口交叉判定，不把这种合理的入口替换误判成缺源。
- 原 EVSir 的历史 DB 数据无法连接：原项目 `.env` 的 DB hostname 是 Docker 内部 `postgres`，而当前 Docker 清单没有原 EVSir Postgres 容器，且没有 EVSir 命名数据卷。本报告不声称已经检查原运行库全部管理员增补源。
- 这次是仓库静态配置差集，没有发起 RSS 请求或抓取验证。候选 feed 的当前可用性、内容比例、授权边界和更新频率仍需在启用前核验。

## 核查证据

- 原项目汽车/科技正式清单、类别、组别、active 条件和间隔：`/Users/yangyong/Projects/EVSir/src/lib/domestic-content.ts:1-352`。
- 原项目种子按 `rssUrl` upsert，并写入 `kind/category/editorialGroup/fetchIntervalMinutes`：`/Users/yangyong/Projects/EVSir/prisma/seed.ts:9-30`。
- 原项目 source 表 id 默认 UUID，RSS URL 唯一：`/Users/yangyong/Projects/EVSir/prisma/schema.prisma:182-204`。
- 历史初始 20 个 source 及 feed URL：`/Users/yangyong/Projects/EVSir/phases/PHASE_02.md:82-107`。
- `Teslarati` 仅出现在原项目按名称将 automotive editorialGroup 回填的迁移：`/Users/yangyong/Projects/EVSir/prisma/migrations/20260808030000_add_editorial_group/migration.sql:6-12`。
- EVSir 2.0 初始来源清单及稳定 ID：`/Users/yangyong/Projects/EVSir 2.0/industry/sources.json:1-...`。
- EVSir 2.0 seed 对 sources 按 ID 仅插新源、不覆盖管理员记录：`/Users/yangyong/Projects/EVSir 2.0/scripts/seed.ts:48-67`。
