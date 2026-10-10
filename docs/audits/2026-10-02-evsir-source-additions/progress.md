# 信源移植进度

- 2026-10-02：开始对照原 EVSir 与 EVSir 2.0；仅查本地代码/配置和本地数据库，不触达生产。
- 2026-10-02：原项目当前 `CURATED_SOURCES` 26条与目标 `industry/sources.json` 26条名称完全重合，目标本机DB也一一对应；所有这26条已迁入，无代码级新源。
- 2026-10-02：发现原项目历史 `phases/PHASE_02.md` 的初始20源表中还有17个未精确收录候选；记录在 `original-source-findings.md`。原项目DB主机名是Compose服务 `postgres`，当前没有 `evsir-db` 容器、数据库卷或SQL/source导出；未启动旧Compose、未连接未知/生产数据库。
- 2026-10-02：候选源只读 preview 发现 Tesla Blog HTTP403、SemiAnalysis 最近条目停留在2025-09；NVIDIA、IEEE、CleanTechnica 可通过现有 RSS 采集器读取，且有可用栏目标签可进行窄范围过滤。
- 2026-10-02：新增 CleanTechnica 电池与充电、IEEE Spectrum 汽车与工程、NVIDIA 智能驾驶与物理 AI 三个旧项目历史来源；写入 `industry/sources.json` 并调用后台 `createSource()` 写入本地数据库，均启用、T2、90分钟调度，不覆盖现有来源。Worker 首轮抓取三源均成功：IEEE 新5条、NVIDIA 新2条、CleanTechnica因与原 EV Feed 重复而新增0条。
- 2026-10-02：首轮新入库7篇进入处理链后因 DashScope 返回 HTTP403 `AllocationQuota.FreeTierOnly` 分析失败；现有内容模型额度耗尽，未修改模型配置、没有重试付费调用。源抓取状态仍为 `ok`。只做源配置校验与本地数据库/Worker 运行核验，未跑自动化测试或触达生产。
