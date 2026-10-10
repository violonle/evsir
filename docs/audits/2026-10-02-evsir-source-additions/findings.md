# 原 EVSir 信源差集发现

> 本文件记录本轮验证，候选数量、源状态和地址需基于当前本地源包与上游回复复核。

## 比较原则

- 按来源身份（publisher/feed purpose）去重，不以名称拼写差异误判为新增。
- 只考虑原 EVSir 已配置且属于汽车、新能源、汽车科技的来源；原项目中与行业无关的内容不带入。
- 有效性证据优先使用本地只读 preview 和第一方/官方 RSS；对需要账号、付费 API 或过期 RSSHub route 的来源先标阻塞。

## 原 EVSir 清单

- 当前代码种子为 `EVSir/src/lib/domestic-content.ts` 的 `CURATED_SOURCES`，共26条；`EVSir/prisma/seed.ts` 按 `rssUrl` upsert。原项目数据库 `Source.id` 是运行时UUID，静态代码没有这些运行时ID。
- 初始来源历史清单为 `EVSir/phases/PHASE_02.md` 的 `Sources (initial 20)` 表。它是早期方案，不等同后续 `CURATED_SOURCES`，仅记录名称、RSS URL、国家。

## EVSir 2.0 当前清单

- `industry/sources.json` 与本地数据库各26条；来源名称集合与原项目当前 `CURATED_SOURCES` 完全重合。本地各来源ID为 `evsir-source-001` 至 `026`，全部启用。
- 旧项目当前26条清单没有可直接新增到2.0的缺口。主页/采集UI不会给出比 `CURATED_SOURCES` 更多的静态源；额外运行时手动源需原项目数据库。
- 原项目 `.env` 的 DB 主机是 Docker compose 服务名 `postgres`。当前 Docker 中没有 `evsir-db` 容器或对应 `postgres_data` 数据卷，也未发现 SQL dump/source export；不启动旧整套 compose、不读取任何旧密钥、不连远端数据库。

## 候选差集

- 早期 `PHASE_02.md` 的20条初始源，去掉已精确收录的 TechCrunch、MIT Technology Review、Electrek 后，还有17个未精确匹配或部分覆盖的来源，已列在 `original-source-findings.md`。
- 高相关候选优先核验：Tesla Blog（汽车厂商一手）、NVIDIA Blog（AI/车载计算）、SemiAnalysis（算力/芯片）、IEEE Spectrum（工程技术）、OpenAI/Anthropic官方新闻和36Kr（中文产业科技）。不建议首批加Hacker News、SpaceNews、Nature、Wired等宽泛/低汽车相关度源。
- 原初始清单中 Tesla Blog feed 预览 HTTP403；SemiAnalysis feed 可解析但最新条目仍停留于2025-09；NVIDIA Blog返回18条，包含AI/硬件与大量消费游戏内容；IEEE Spectrum返回30条，首条为活动/注册信息，需噪声筛选。

## 预览与首轮抓取结果

- 当前已完成预览：Tesla Blog 403（不宜加入）；NVIDIA Blog 18条；SemiAnalysis 10条但陈旧至2025-09；IEEE Spectrum 30条且夹杂活动推广。
- OpenAI、Anthropic、36Kr、AI News、The Verge、Ars Technica、Reuters/Bloomberg Tech、Wired、Nature、SpaceNews及CleanTechnica全站源待核验后再决定是否加入。

## 2026-10-02 新增信源与运行核验

- 原 `CURATED_SOURCES` 的26条确实无差集；本次从原 EVSir `phases/PHASE_02.md` 的历史来源目录中挑选并验证3条补充源。来源 URL 均取自旧项目清单，RSS 分类值以实际 feed 返回为准。
- `evsir-source-027` CleanTechnica 电池与充电：全站 RSS 最近45条，按电池、储能、EV充电、V2G、氢能商用车等栏目过滤。避免以全站feed无差别收录太阳能/消费科技。来源使用90分钟调度、首轮最多8条、摘要模式。首轮8条全部与已入库的 CleanTechnica EV feed 内容重复，唯一URL去重后新增0条；该源仍能补充未来仅按储能/电池类别发布的文章。
- `evsir-source-028` IEEE Spectrum 汽车与工程：最近30条，按EV/Tesla、汽车制造、电网、芯片与Physical AI栏目过滤，并将URL限制到 `spectrum.ieee.org` 文章域，排除RSS中活动报名、外站广告/转载链接。90分钟调度、首轮最多8条；首轮新建5篇。
- `evsir-source-029` NVIDIA 智能驾驶与物理 AI：最近18条，仅允许Driving、Robotics、Physical AI、Jetson/Isaac等标签。90分钟调度、首轮最多8条；首轮新建2篇。
- 3条源均由 `industry/sources.json` 持久化，并使用 `createSource()` 写入本地数据库；不运行会改写主题、标签、实体、图索引的全量 `scripts/seed.ts`。配置经 `assertSupportedConfig()` 校验，后台 `sourceIdentity` 查重均未发现已存在记录。
- 本地 Worker 自然调度首轮后，3条来源 health 均为 `ok`，无抓取错误；IEEE/NVIDIA 新增的7篇已进入现有内容处理链。但其 `processing_state=failed`，处理错误为 DashScope HTTP 403 `AllocationQuota.FreeTierOnly`，即供应商免费额度用尽。它们未进入精选/公开发布；没有改模型供应商配置，也没有发起重试/付费调用。该模型供应商问题会影响整个站点的 AI 处理，不是新增信源抓取配置问题。
- 配置结构与 RSS 抓取/过滤经本地代码直接验证；未运行自动化测试套件、typecheck 或 build。没有触达生产。
