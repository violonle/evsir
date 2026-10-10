# EVSir 2.0 判选与后台融合实施计划

> **For Codex:** 按阶段逐项实施；每阶段先保持自动化链路可运行，再迁移管理界面和人工操作。

**目标：** 保留 AIHOT 的自动采集、材料版本、分阶段分析、调用回执和发布主链，采用 EVSir 四维评分与发布阈值，并把登录后的后台交互与页面框架迁移为 EVSir 风格。

**架构：** Fastify API、pg-boss worker、PostgreSQL 及 AIHOT 管理员认证继续作为运行基础。EVSir 后台页面和信息层级适配到 React Router 管理端；管理页读现有运行态、明确触发人工命令，不拥有定时调度或自动处理逻辑。读者端和 RSS/API/MCP 仍从 AIHOT 的统一 publication 层读取。

**技术栈：** Node.js 24.11+、TypeScript、React Router SSR、Fastify、PostgreSQL/postgres.js、pg-boss、Tailwind CSS。

---

## 固定约束与已核验事实

- **自动化不变：** 不改 `apps/worker/src/schedules.ts` 的调度策略、队列语义和 worker 自动处理入口。管理页加载只读；需要人工触发时调用现有 admin API，使用 AIHOT 管理认证、CSRF 和审计。
- **认证不变：** 登录会话、管理员密码/飞书 allowlist、`adminHandler` 与 API 权限仍由 AIHOT 提供。迁移 EVSir 的登录后框架，不搬入 EVSir 的身份、角色或会话实现。
- **评分合并：** 保留 AIHOT 的预筛、两个独立评分调用、结构抽取、理解/摘要分支、receipts、预算和 SelectBench。两个评分调用都输出 EVSir 的 importance/novelty/trend/recency 四维分值；先分别按 40/20/20/20 加权，再对两次结果取均值，作为总分。
- **发布阈值：** 采用 EVSir 的 `autoPublishScore`、`autoFeatureScore`，默认值分别为 60 和 85；总分 40 是进入待审核状态的下限。信源 tier 保留在内容和评测记录中，不再叠加一套互相冲突的最终发布门槛。预筛相关性、审核/精选状态、publication 可见性继续分开存储和判断。
- **信源对比：** 当前两边代码定义的 26 条 EVSir RSS 信源名称和规范化 URL 全部匹配，均为 editorial 类型；静态配置里没有额外的 EVSir 独有 feed 可再添加。EVSir 后台动态新增、未导出的数据库信源不在此结论内；不读取生产数据库。
- **后台能力差距：** EVSir 有信源、文章/信号、图谱、脉络、趋势、模型提供商/模型等页面；代码中没有提示词管理页面。提示词管理采用 EVSir 后台页面风格，底层保留 AIHOT 的分阶段能力、prompt hash、回执和 SelectBench，并补版本化编辑/启用流程。
- **只读源边界：** `/Users/yangyong/Projects/EVSir` 是对照源，不写入；所有实现位于 `/Users/yangyong/Projects/AIHOT-main`。

## 阶段 10：统一 AI 判选语义

**涉及文件：**

- `packages/backend/src/editorial/analyze.ts`
- `packages/backend/src/editorial/models.ts`
- `industry/prompts/selection-score.md`
- `industry/selection.ts`
- `packages/backend/src/publication/rules.ts`
- `packages/backend/src/publication/publish.ts`
- `packages/backend/src/admin/settings.ts`
- `apps/web/app/routes/admin/settings.tsx`
- 如状态无法安全映射到现有分析/发布字段，再添加末尾编号的 `database/migrations/` migration。

**步骤：**

1. 明确 score 响应 schema 为四维数组，每次独立评分都保存自己的四维输出、加权总分和模型/receipt id。
2. 两次评分均完成后，按 EVSir 权重计算每次总分并取均值；错误或 content-filter 拒绝按 AIHOT 现有失败与拒绝语义处理，不把缺失分数默认为通过。
3. 把预筛相关性、EVSir 发布状态和 AIHOT `eligible/selected/visibility` 分层映射；草稿不对外，待审核保留人工审核入口，自动发布与自动精选分别使用两个 EVSir 阈值。
4. 在 AIHOT 管理设置中显示和修改 EVSir 阈值；更新只影响新分析与明确重判的内容，读页面不会重跑历史分析。
5. 将四维分数写入分析输出和 SelectBench 结果，保留 AIHOT 的 receipts、prompt hash、模型选择和预算统计。

**验收：** 每个分析结果可追溯两次原始四维评分、加权总分、阈值版本、模型、prompt hash 与 receipts；公开状态由 publication 规则统一确定。

**状态：** 核心代码已接入；新模型结果保存四维均分、两次原始评分和 EVSir 发布状态；后台设置可修改自动发布/精选阈值，人工内容修正可覆盖发布状态。0044/0045 已在本地库应用；类型检查和 Web 构建通过。没有调用模型，也未运行测试套件。

## 阶段 11：信源配置对齐

**涉及文件：**

- `industry/sources.json`
- `industry/taxonomy.ts`
- `scripts/seed.ts`
- `docs/sources.md`

**步骤：**

1. 保留 AIHOT 来源 kind/config、分级、参与模式、频率和预算约束。
2. 用两边规范化名称和 URL 的差异表复核去重结果；静态 EVSir 26 条已全量匹配，因此默认不重复导入。
3. 如取得 EVSir 本地导出，再只新增差异项；保留 first-party、语言、汽车分类与归属主体映射，并标出不受现有 adapter 支持的来源类型。
4. 对配置变更执行 seed 幂等性和 source adapter 对照核验；不触发真实抓取。

**验收：** AIHOT 为调度和采集配置的唯一基准；新增项都能说明来源、adapter、领域和重复检查结果。当前静态配置差异为零。

**状态：** 代码定义的来源包比对已完成：两边 26 条 RSS 名称和规范化 URL 全匹配；没有可安全追加的静态“EVSir 独有”信源。未读取 EVSir 生产/动态数据库。

## 阶段 12：EVSir 风格后台框架与导航

**参考文件：** EVSir `src/app/admin/layout.tsx`、`src/components/admin/AdminSidebar.tsx`；AIHOT `apps/web/app/routes/admin/layout.tsx` 与 `apps/web/app/routes/admin-login.tsx`。

**实现文件：**

- `apps/web/app/routes/admin/layout.tsx`
- `apps/web/app/routes/admin/index.tsx`
- `apps/web/app/app.css`
- `apps/web/app/routes.ts`
- `apps/web/app/components/Logo.tsx` 与 `apps/web/app/features/admin/ui.tsx`（仅需要统一框架组件时）

**步骤：**

1. 移植 EVSir 管理侧栏分组、宽屏内容区、页面标题/说明、卡片与表格密度，落到 React Router。
2. 登录仍走 AIHOT `/admin/login`、`/api/auth/*` 与 admin session；后台 loader/action 继续由现有 `adminGet` / `adminHandler` 做鉴权。
3. 将 AIHOT 当前功能放进 EVSir 信息架构：内容、信源、行业洞察、运行、模型与评测、设置、审计。
4. 不引入 EVSir RBAC；只展示 AIHOT 当前实际支持的管理员身份与授权范围。

**验收：** 未登录访问受保护管理页仍跳转登录；登录后所有已挂载后台页面共用 EVSir 框架；公共端 shell 不受影响。

**状态：** 已完成第一版后台外壳：EVSir 风格分组、侧栏、管理页宽度和页面层级已接入；信源工作台和图谱/趋势页面已使用 AIHOT 数据与操作适配。

**2026-09-30 信息架构收敛：** 用户要求把 EVSir 过多的同类后台入口合并为每组约 3–5 项，并保持 AIHOT 后端及后台框架不变。当前左侧导航收敛为“内容与情报、运营、系统”三组，入口数为 4 / 5 / 3。内容与情报组保留内容管理、提报反馈、图谱/脉络和趋势管理；图谱/脉络下的页面视图切换仍可用。运营组的信源异常复用现有健康筛选，任务与回执入口定位到运行页现有区块。模型目录、评测、设置、审计均保留原路由，模型内页现有子导航不变。AIHOT 的内容筛选仍在内容管理页内使用。此次只修改 Web 导航和运行页锚点，不改 API、认证、数据库、worker 或自动调度。

**验证：** `npm run typecheck` 和 `npm run build -w @evsir/web` 通过；Computer Use 在本地 `/admin/articles` 确认合并后的三组导航及 12 个入口均正确渲染。前一批已审阅桌面和 390×844 窄屏布局，但本次合并后未重新截图检查移动端。内容库暂无文章数据；浏览器原 `/admin/runs` 标签仍显示 500，本次导航变更不涉及该页数据加载，也未诊断此运行错误。未运行测试套件。

## 阶段 13：信源到发布的运营工作台

**参考文件：** EVSir `/admin/sources`、`/admin/articles`、`/admin/signals`、`/admin/tasks`、`/admin/logs` 页面与对应 admin API。

**AIHOT 落点：**

- `apps/web/app/routes/admin/sources.tsx`、`source.tsx`、`source-new.tsx`
- `apps/web/app/routes/admin/articles.tsx`、`article.tsx`、`runs.tsx`
- `packages/backend/src/admin/sources.ts`、`content.ts`、`runs.ts`
- `apps/api/src/routes/admin.ts`

**步骤：**

1. 信源列表与详情按 EVSir 的表格、健康度、筛选、预览、手动采集和修改确认交互组织；读写仍走 AIHOT source API。
2. 内容列表对齐 EVSir `/admin/articles`：顶部状态统计，内容范围、处理状态、行业分类筛选，标题/ID/URL 搜索和分页；列表状态以 AIHOT processing/publication 字段为准。
3. 单条内容沿 EVSir 的列表→条目详情操作路径进入 AIHOT 完整链：source → fetch run → discoveries/revisions → body extraction → 分阶段 analyses/receipts → event/fact/story → publication。保留人工修正、公开范围、SEO、重跑阶段、事件归组/拆分等 AIHOT 能力。
4. 运维页保留 AIHOT 队列、定时任务、回执、失败重排与审计工作流；页面加载只读，只有人工按钮显式提交命令，不在 loader 中采集、排队或重评分。

**验收：** 任意公开/未公开文章均可追溯到信源和处理阶段；人工操作有权限、CSRF、审计记录；浏览页面不会触发采集或付费模型。

**状态：** 内容列表已从仅关键词诊断改为 `/admin/articles` 工作台，完成 EVSir 风格统计/范围筛选/处理状态/分类/搜索/分页，并指向 AIHOT 全链路详情；旧 `/admin/content` 页面路由和内部链接已移除，底层 AIHOT API 保留。已在本地管理员会话核对默认列表和待审核筛选均正常。类型检查、Web 构建通过；本地数据库当前没有内容行，因此只验证空状态与筛选路由，未触发采集、模型调用或人工处理。

## 阶段 14：图谱、脉络、趋势管理页面

**参考文件：** EVSir `/admin/graph`、`/admin/threads`、`/admin/trends`、`/admin/entities` 页面。

**AIHOT 落点：** `packages/backend/src/admin/graph-threads.ts`、`packages/backend/src/admin/trends.ts`、`packages/backend/src/intelligence/`、`apps/api/src/routes/admin.ts`、`apps/web/app/routes/admin/graph-threads.tsx`、`admin-trends.tsx`。

**步骤：**

1. 导航拆成“图谱/脉络”和“趋势”两个入口。图谱/脉络页内部用 EVSir 风格的统计、列表/详情、证据项钻取组织实体关系与主题事件；趋势页用可搜索表格及单主题日序列/发展详情呈现指标。
2. 继续操作 AIHOT `entities/entity_mentions/entity_relations/stories/publications` 和 topic-derived trends；不引入 EVSir 的 graph/thread/trend 第二套表。
3. 图谱缺失项可由管理员显式补建，复用 `indexEntityGraphBacklog`，限定批量并记录审计；实体证据修正和事件归组继续从 AIHOT 内容详情操作。
4. AIHOT 趋势是基于当前可见精选内容即时计算，没有持久化 `Trend` 记录；管理页只提供筛选、详情、证据钻取，不伪造启停/删除 CRUD，也不改静态主题词典。

**验收：** 公共与后台查询同一 AIHOT 证据；公开 graph/thread/trend 查询继续遵守 publication gate；管理页读取不启动重算，显式补索引操作有权限、批量上限和审计。

**状态：** 左侧已拆为“图谱/脉络”和“趋势”。图谱/脉络页按 EVSir 风格展示统计、主体/主题列表与关联证据详情；趋势页展示可搜索的七日对比、14日日序列及支撑内容。图谱补建复用 AIHOT `indexEntityGraphBacklog`，每次上限 200、要求原因并写审计，不调用模型。趋势仍为 AIHOT publication 实时派生，不新增 EVSir Trend 表或伪 CRUD。类型检查、Web 构建和本地两个页面的空状态/导航已核验；本地精选证据为空，尚未验证带真实图谱、脉络和趋势行的详情交互，也未触发补索引按钮。

## 阶段 15：模型、提示词与评测

**参考文件：** EVSir `/admin/providers`、`/admin/settings` 和 AI pipeline provider API。

**AIHOT 保留项：**

- `apps/web/app/routes/admin/models.tsx` 的 capability → model 选择
- `apps/web/app/routes/admin/models-evaluation.tsx` 与 `models-evaluation-run.tsx`
- `packages/backend/src/providers/receipts.ts`、预算熔断、模型拒绝/回执核对
- `industry/prompts/` 的 prompt 内容哈希与模型处理流水线

**步骤：**

1. 将供应商和模型 catalog 迁入 AIHOT PostgreSQL 管理表；`llm.ts` 只保留 OpenAI-compatible 请求/receipt 适配器，不再含模型目录。后台增删改供应商和模型，API Key 以 AES-256-GCM 加密，仅返回掩码；runtime 使用同一目录。
2. 将当前 capability → model override 保留在模型页。只有 active 且配置完整的模型可切换；服务标识稳定用于 receipts/budgets。禁用/删除被能力使用的 provider/model 需要先解除引用。
3. 迁移现有预设模型 ID 到数据库，提供一次性 legacy `.env` 导入脚本；不保留 runtime 环境变量 fallback。新增 `MODEL_CATALOG_ENCRYPTION_KEY` 只用于数据库密钥加密。
4. 增加版本化 prompt 管理：读取现有 `industry/prompts/` 为初始版本，编辑会生成不可变版本与内容 hash；人工显式启用新版本并记录操作者/时间。
5. 每次调用仍固定记录实际 prompt hash、模型和 receipt；SelectBench 按四维评分、总分、阈值结果显示模型差异。发布阈值更新只改变未来处理，历史重算须人工发起。

**验收：** Provider/model CRUD 直接改变 AIHOT worker 可用 catalog；密钥只存在加密数据库字段和管理员输入通道，不返回明文、不写审计日志；capability override、prompt revision、threshold、receipt 和评测结果可追溯；页面加载不发模型请求。

**状态：** 模型配置、供应商与模型目录、SelectBench 已并入 EVSir 风格的同一侧栏入口，页内提供“模型配置与调用 / 供应商与模型 / 评测与 SelectBench”三个分栏。Provider/model catalog 已迁入 AIHOT PostgreSQL，`providers/llm.ts` 仅保留 OpenAI-compatible 请求与 receipt 适配器；API Key 用本地 `MODEL_CATALOG_ENCRYPTION_KEY` 派生的 AES-256-GCM 加密，后台只返回掩码。能力级选模、切换审计、SelectBench 导入/对比和四维评分明细保留；禁用/删除仍被能力使用的模型会被拒绝。0046/0047 已在本地应用，预置 5 个供应商、9 个模型；legacy 环境导入器在当前本地 `.env` 导入 0 个旧配置。类型检查和 Web 构建通过；后台目录页/供应商表单已本地核验，采集/模型安全阀关闭且队列空后仅重启了 API/worker，未调用模型。实际 provider CRUD 保存、加密密钥轮转、配置模型后 worker 端到端调用及 SelectBench paid run 尚未验证；提示词版本管理、回执/预算专页待实现。

## 阶段 16：保留 AIHOT 独有管理能力

- 将 SelectBench、预算熔断、调用 receipts、任务恢复、审计和反馈管理纳入 EVSir 分组导航。
- 现有的登录授权和 API 鉴权保持不变；页面新增操作复用既有 admin API 守卫、CSRF 和 audit。
- 将 EVSir 会员等级、会员权益和会员/订阅/支付管理接入 AIHOT 读者账户与后台；不迁入广告等当前产品范围外的功能。

**验收：** AIHOT 后台当前可用的运营和安全能力均能从新导航到达；移除的旧入口无残留死链接。

**2026-09-30 会员功能移植：** 公共端新增 `/pricing` 会员方案页，个人设置显示当前等级，观察清单保留免费用户 20 项限制，AI 分析师及其历史记录作为高级会员权益。后台“运营 → 会员管理”包含会员账户、订阅记录、套餐与支付三个页签；人工授予/撤销要求填写原因并写审计，既有管理员登录、CSRF 和 API 守卫不变。Paddle 价格与支付配置由后台维护，API Key 和 webhook secret 使用现有加密密钥以 AES-256-GCM 加密，页面只返回掩码；结账由服务器创建 transaction，webhook 按原始请求体验签并按事件 ID 去重。原有 AIHOT reader/session、newsletter、采集和 worker 调度保持现状。

**验证：** `npm run typecheck`、`npm run build -w @evsir/web` 通过；本地 `0049_membership_checkout_config.sql` 已应用。`/api/health`、`/api/membership` 和 `/pricing` 返回 200；未登录访问 `/admin/members?view=payment` 返回预期登录重定向，未登录访问会员管理 API 返回 401。后台数据查询仅核验账户/订阅汇总，不输出读者资料。没有运行测试套件、执行真实 checkout/webhook、保存 Paddle 凭据、调用付费服务或连接生产环境。

**边界：** 本地尚无 Paddle API Key、Client-side Token、webhook secret 或价格记录，因此购买入口保持关闭；真实付款与回执后的会员同步尚未验证。`npm audit --omit=dev` 报告既有 `satori → fflate` 依赖链有 2 项 moderate advisory，自动修复会强制降级 Satori，本次未做破坏性依赖改动。

**2026-09-30 原版对照（`AIHot-Backup` 只读快照）：** 原版核心后台能力——信源管理、内容诊断/详情与人工修正、运行队列/失败重排/回执/投递、反馈处理、模型能力切换、SelectBench、通知目标与预算设置、审计——均在 EVSir 2.0 找到对应页面或等价入口。内容诊断已扩展为内容工作台；SelectBench 移入模型与评测子页；供应商/模型目录、判选阈值、图谱/脉络/趋势是 2.0 新增或融合的能力。`/admin` 两版都重定向到信源页，没有丢失独立总览页。

**确认的原版差异：** `AIHot-Backup/industry/features.ts` 将 Codex 重置监控与模型榜置为启用；EVSir 2.0 将两项设为关闭。Codex 重置后台 `/admin/monitor` 及其事件/帖子人工核对页已移除，相关 admin API 也因 feature flag 返回未注册；模型榜的公开页面同样关闭，运行页中的模型榜来源卡片不会产生数据。这两项是 AI 行业可选模块，现按汽车产品范围有意停用。原版和当前都没有提示词版本管理后台；它仍是 EVSir 2.0 融合计划中的待办，不属于原版缺失。

**审阅边界：** 依据原版备份与当前源码/路由/功能开关做静态对照，没有修改 `AIHot-Backup`；未读取运行数据库或进行生产验证。

## 阶段 17：融合验收

- 静态检查：评分、发布阈值、source diff、worker schedule/queue 调用关系。
- 构建检查：`npm run typecheck`、`npm run build -w @evsir/web`。
- 本地流程检查：source trace、analysis/output fields、publication gate、admin login、菜单与关键管理页面。
- 自动化隔离：验收期间 `COLLECT_ENABLED=false`、`MODEL_CALLS_ENABLED=false`、通知/IndexNow 安全阀关闭；不连接生产库或付费服务。
- 明确报告 code/build、当前本地运行、人工交互验收和未接入数据库/生产动态配置的边界。

**2026-09-30 后台功能补充：** EVSir 的 AI 分析审阅、日报编辑、固定分类统计、标签词典及实体管理已映射到 AIHOT 的 `reader_analyst_queries`、`reports`/`report_revisions`、industry taxonomy、`editorial_tags` 和 `entities`。新增知识库分组；运营组将队列/回执快捷入口合并为一个入口，运行页内仍有两个锚点。日报保存追加 revision；人工生成仅在管理员明确点击后调用现有 `composeDaily`，删除日报需要原因并连同其 revisions 一并删除，均不改 `apps/worker/src/schedules.ts`。分类 key 保持固定；实体停用只从公开图谱和后续分析目录隐藏，保留历史证据。0050 已在本地应用。`npm run typecheck` 和 `npm run build -w @evsir/web` 通过；数据库查询确认 6 个分类、34 个主题标签、42 个活动实体、8 篇日报、0 条读者 AI 分析；模型调用安全阀关闭。五个后台页面的未登录 SSR 均重定向登录，管理 API 均返回 401。本轮未运行测试套件、未启动 worker、未触发采集或付费模型；未做已登录浏览器的管理页视觉核验。
