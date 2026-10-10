# EVSir 2.0 后台分析、日报与知识管理实施计划

> **For Codex:** 在当前 AIHOT-main 工作区按任务顺序实施；EVSir 仅作只读界面与行为参考。

**目标：** 将 EVSir 的 AI 分析审阅、日报、分类/标签和实体管理能力映射到 EVSir 2.0 后台，同时保留 AIHOT 数据模型、鉴权、审计与自动化。

**架构：** Fastify 的 `/api/admin/*` 使用现有 `adminHandler`（会话与 CSRF），React Router 后台复用 EVSir 风格侧栏和 `AdminPage`、`DataTable`、`ReasonDialog`。日报仍读写 AIHOT `reports`/`report_revisions`，读者分析仍读 `reader_analyst_queries`，图谱实体仍使用 `entities`/`entity_mentions`/`entity_relations`。

**Tech Stack:** TypeScript、React Router SSR、Fastify、postgres.js、PostgreSQL、Zod、现有后台 UI 组件。

---

## 范围与数据决策

- EVSir `/admin/analyst` 是读者 AI 分析问答的审阅页；移植为 AIHOT `reader_analyst_queries` 的只读查询台，支持搜索、分页、查看引用，不新增第二套分析执行器。
- EVSir `/admin/daily` 管理日报列表、内容、文章和生成。AIHOT 对应的数据是 `reports` 中 `kind='daily'` 的报告，编辑时写 `report_revisions` 并审计；明确点击“生成今日日报”才调用现有 `composeDaily`，不改变 worker 定时调度。
- AIHOT 的六个分类 key 是行业/API/URL 契约，分类管理按 EVSir 原页展示分类说明与内容统计，不允许改 key 或删除分类。
- AIHOT 已有文章主题标签，但没有持久化标签词典。新增 `editorial_tags` 作为主题标签的管理来源，导入当前 `TOPIC_TAGS` 与同义词；模型分析、标签归一化及读者 AI 分析检索读取数据库中的启用词条。分类标签仍来自固定分类；实体词条来自实体管理，避免复制第二套实体表。
- 图谱实体沿用 AIHOT `entities` 表；后台可创建、编辑、停用和恢复。停用只隐藏公共图谱和新处理词典中的实体，保留历史提及与关系证据。
- 导航合并“内容与情报”。其菜单顺序为内容管理、分类管理、标签管理、日报管理、实体管理、图谱/脉络、趋势管理、AI 分析；运营管理包含运行总览、会员管理、信源监测、提报反馈、任务与回执。任务与回执在运行页提供两个锚点导航。

## Task 1：后台 AI 分析审阅

**涉及文件：** `packages/backend/src/admin/analyst.ts`、`apps/api/src/routes/admin.ts`、`apps/web/app/routes/admin/analyst.tsx`、`apps/web/app/routes.ts`、`apps/web/app/routes/admin/layout.tsx`。

- 新增只读分页查询，按问题、回答或邮箱搜索；仅返回分页记录及引用计数/引用 JSON。
- 新增后台页面呈现提问者邮箱、会员计划、提问时间、问题、回答和引用；列表默认折叠长回答。
- 所有读取走管理员鉴权；页面加载不触发模型调用。

## Task 2：日报管理

**涉及文件：** `packages/backend/src/admin/daily.ts`、`apps/api/src/routes/admin.ts`、`apps/web/app/routes/admin/daily.tsx`、`apps/web/app/routes.ts`、可能修改 `apps/web/app/routes/admin/runs.tsx`。

- 列出最近日报，读取 `reports` 内容及 revision 元数据。
- 编辑 lead、栏目和条目；允许从当前公开精选内容搜索并加入条目，或从日报移除条目。
- 保存需要原因；事务内追加 `report_revisions`、更新主记录 revision 并写 audit。
- 生成今日日报是独立的人工按钮；明确确认与原因后调用现有 `composeDaily`，页面 GET 不生成、不排队，也不更改自动调度。
- 删除单篇日报需填写原因并二次确认，审计后删除 `reports` 主记录及其级联 revision；不影响其他 kind 的报告。

## Task 3：分类与标签管理

**涉及文件：** 新迁移 `database/migrations/0050_admin_taxonomy_entities.sql`、`packages/backend/src/admin/taxonomy.ts`、`packages/backend/src/editorial/vocabulary.ts`、`packages/backend/src/editorial/analyze.ts`、`packages/backend/src/editorial/writing.ts`、`packages/backend/src/accounts/analyst.ts`、`apps/api/src/routes/admin.ts`、后台分类/标签页面和路由。

- 分类页读取固定六分类，展示 key、名称、分区、指南及 publication/精选数量。
- 新增主题标签词典表并种入现有行业标签；支持新增、重命名、别名、启用/停用。写操作要求原因并审计。
- 后续 AI 分析将只使用启用词条；停用不改写历史 analysis/publication 标签。
- 标签使用统计来自 `publications.tags`，不以静态样例或 mock 数据补全。

## Task 4：图谱实体管理

**涉及文件：** 同一迁移、`packages/backend/src/admin/entities.ts`、`packages/backend/src/intelligence/entities.ts`、`packages/backend/src/intelligence/graph.ts`、`packages/backend/src/editorial/analyze.ts`、`apps/api/src/routes/admin.ts`、实体后台页面和路由。

- 分页搜索实体名、别名与类型；展示活动状态、提及/关系证据数量和最近出现时间。
- 支持新增、编辑名称/类型/别名及停用/恢复；所有更改要原因和审计。
- 结构分析提示词读取当前实体目录；图谱索引以数据库实体为准，不再用静态 ID 白名单阻止管理员新增的实体。
- 停用实体在公共 graph/thread 查询中隐藏，但保留历史 evidence；恢复后原 evidence 仍可见。

## Task 5：导航、文档与验证

- “内容与情报”中将分类管理、标签管理、实体管理直接放在内容管理下方，日报管理放在标签管理下方；“运营管理”承载运行总览、会员管理、信源监测、提报反馈、任务与回执。
- 本地应用数据库迁移；只核验当前本地数据库，不连接生产库。
- 运行 monorepo typecheck 和 Web build；通过本地 HTTP/SSR 核验页面与未授权 API 行为；不运行测试套件，不触发 collection worker 或模型任务。
- 更新主融合计划与 Obsidian EVSir 项目页，记录验证范围和真实支付/模型运行边界。

## 实施状态（2026-09-30）

- Task 1 完成：`/admin/analyst` 只读审阅 AI 分析问答，按问题/回答/邮箱搜索并分页，显示会员计划与引用明细；后台页面加载不调用模型。
- Task 2 完成：`/admin/daily` 管理 AIHOT daily reports，可编辑主标题/导语、栏目条目摘要，添加/移除当前公开精选内容；保存追加 report revision 并记审计。管理员可填写原因后删除单篇日报，删除同步清除该日报 revisions 并记录审计。模型调用关闭时“生成今日日报”按钮禁用，人工命令复用 `composeDaily`，没有修改 worker schedules。
- Task 3 完成：`/admin/categories` 按 EVSir 原行为只读展示行业固定分类及内容计数；`/admin/tags` 管理数据库化主题标签、同义词、启停与排序。0050 从现有行业词典初始化标签；后续分析、标签归一化和读者 AI 搜索读取活动词条。分类 key 不可编辑，实体类标签由实体表统一管理。
- Task 4 完成：`/admin/entities` 支持实体创建、编辑、停用和恢复。停用保留 mentions/relations；图谱读取排除停用实体；AI 结构提示词与图谱索引接受后台新增的实体。
- Task 5 完成：侧栏按“内容与情报”“运营管理”“系统”分组；分类管理、标签管理、实体管理位于内容管理正下方，日报管理位于标签管理下方，提报反馈位于运营管理下。运营组整合任务/回执入口，运行页提供队列和回执定位链接。0050 在本地数据库应用。
- 验证：`npm run typecheck` 和 `npm run build -w @evsir/web` 均通过。直接查询核验 6 个分类、34 个主题标签、42 个活动实体、8 篇日报、0 条 AI 分析记录；`/api/health` 为 200；新增管理 API 未登录均为 401；新增 SSR 页面未登录均重定向 `/admin/login`。未登录状态下未核验后台登录后的视觉细节；没有运行测试套件、worker、采集、AI 模型或付费调用。

## 菜单归类调整（2026-10-01）

- 按后续要求取消单独的“知识库”菜单组：分类管理、标签管理、实体管理直接归入“内容与情报”，并紧跟在内容管理下方。
- “日报管理”也归入“内容与情报”，并排在标签管理下方；“提报反馈”归入“运营管理”。当前导航顺序以本节及 `apps/web/app/routes/admin/layout.tsx` 为准。
