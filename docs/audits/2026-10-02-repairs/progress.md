# 2026-10-02 分阶段修复进度

- 已读取根/项目指令、README、精选规则、部署说明、EVSir 记忆；当前目录无 Git 元数据。现有 Worker 是 `node --watch`，采集/模型开启。回归只连本地 `_test` 数据库。
- 根因假设已由隔离红测证实：新分阶段 purpose 未被旧 `analyze_article` guard 识别；pending_review 被 `isPoolEligible` 当成可公开；测试脚本对会员接口预期 200；分析 stub 对提示词旧文案做字符串匹配。
- 阶段 2：回执释放改为按当前五个分析阶段 + `article:<id>@<revision>` subject 重排队，receipt/attempt/article/queue 在同一事务；增加对旧版本“已释放但未入队”文章的单次自动恢复并写审计。隔离红测先失败（2 个案例），修复后 `tests/receipts.test.ts` + `tests/publication.test.ts` 21/21 通过。
- 阶段 3：公共池只接收 `published`，或明确人工精选/发布覆盖的 `pending_review` 内容；`draft` 不可由精选标记绕过。新增 0061 数据修复迁移。隔离回归确认低分待审核从 `/all` 搜索结果消失、已有人工精选仍可见。
- 阶段 4：smoke 已按匿名会员 API 402 收费墙断言；分析测试分类改为比较导入的 `PREFILTER_SYSTEM`，不再依赖提示词文案；intelligence API 测试也更新为验证匿名402。最终 typecheck 通过；干净隔离库完整自动化套件 135/135 通过。
- 阶段 3：将 migration `0061_pending_review_visibility.sql` 应用到本机业务库；低于60分且未人工发布/精选的 99 条待审核 publication 已从 eligible 池排除，21 条显式手工精选仍 eligible。无需重发内容或调用模型。
- Worker 使用的 `node --watch` 对共享 backend 模块变化存在延迟；在确认队列空闲、无 pending receipt 后优雅重启为单实例，最终进程加载RSSHub守护代码。Worker 自动分两批将403篇旧版“已放行但未入队”的材料排队；其中1篇二次未知仍在 failed/人工核账状态，未第三次自动计费。
- RSSHub：Docker Desktop 原未运行；启动后发现一个既有 `evsir2-rsshub-local` 容器按 `unless-stopped` 策略恢复，根页HTTP200。Docker Desktop同时恢复本机其他项目的既有容器；没有停止或修改这些容器。
- 旧RSSHub路由的4个源已处理：汽车之家、第一电动网改用同一原站web_list，盖世汽车改用原站RSS；预览候选分别67/20/20。Worker实抓汽车之家、第一电动网二次检查新增52/12，盖世汽车首轮新增8。电动邦保留有效路由，并增加“仅匹配RSSHUB_URL本地origin”的SSRF受限例外；恢复后的重试发现25条、没有重复入库，来源状态转`ok`。
- 阶段 6：39篇历史JSON解析失败按单一精确错误组调用后台 `requeueFailedArticles`，返回 `requeued=39` 并写审计。重跑后失败池中 `No JSON object in model output` 计数为0；历史抓取/模型限额配置无需调整。
- 尚未修复：懂车帝RSSHub namespace已不存在，原站列表URL响应为空。按项目指令没有擅自更换信息源，等待用户决定是否替换。
- 最终复验：业务库低于60分pending_review且无人工覆盖121条、eligible=0；显式手工精选21条仍eligible。失败池JSON解析错误为0；剩余1条二次receipt_unknown。`npm run typecheck`、隔离完整suite 135/135、本地smoke全部通过；临时`_test`数据库已清理。修复报告已落盘，Obsidian项目记忆已追加验证范围和未决边界。

## 错误与处理

- 多文件补丁曾引用未创建的 `progress.md`，补丁未应用；创建后重试。
- 历史失败重排队脚本两次在执行前失败（zsh模板字符串引用、把TypeScript `!` 断言写进JavaScript）；没有数据库写入，改用heredoc和普通JS校验后成功。
- 多语句psql诊断只显示最后一条SELECT结果；拆分查询后核实，没有写入。
- Worker的Node watch对共享backend模块重载延迟；确认队列空闲后优雅重启单实例，避免新旧Worker并行。
