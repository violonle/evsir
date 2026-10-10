# EVSir 2.0 开发记录

## 2026-09-30 - AI 判选融合阶段 10

- 评分：保留 AIHOT 的预筛、两次独立评分、并行结构抽取、理解/摘要分支、调用 receipts 和 SelectBench；每次评分输出 EVSir 四维（重要性/新颖度/趋势/时效性），按 40/20/20/20 合成总分。
- 发布：新增 `publish_status`（published/pending_review/draft）；默认 60 自动发布、85 自动精选、40 以下草稿；阈值保存在 AIHOT settings 并在后台可审计修改。精选仍走 AIHOT publication visibility 与事件归组释放门槛。
- 人工干预：内容诊断现在可覆盖发布状态；页面加载不触发队列任务、抓取或模型调用。worker 调度和队列代码未改。
- 评测：SelectBench 保留既有流程，额外存储每次四维分数和平均分；分数列精度扩展为两位小数。
- 来源：EVSir 与 AIHOT 当前代码定义的 26 条 RSS 名称/URL 全匹配；没有额外静态信源需要导入，未连接 EVSir 生产或动态数据库。
- 验证：本地迁移 0044/0045 已应用，数据库分析状态表目前无历史分析行；`npm run typecheck`、`npm run build -w @evsir/web` 通过。没有调用模型或运行测试套件。
- 未完成：第一版后台外壳、内容处理工作台和图谱/脉络/趋势入口已接入 EVSir 风格；提示词版本管理及含实际数据的交互核验继续按后续阶段推进。

## 2026-09-30 - 模型与评测纳入 EVSir 后台框架

- 导航：侧栏将模型和 SelectBench 合并为单一“模型与评测”入口；模型能力切换与 SelectBench 列表/逐条复核使用页内分栏，统一在 EVSir 风格后台壳中展示。
- 保留能力：分析 capability 选模、近期调用/费用/耗时、切换历史、人工导入评测报告、同批金标指标和逐条模型决策/四维评分/receipt 追溯均保留；仍由 AIHOT admin API、CSRF 和审计负责。
- 路由：评测列表与逐条页面迁至 `/admin/models/evaluation`；删除旧 `/admin/selectbench` 前端路由，不增加旧路径兼容层。后台 API 路径仍供页面和导入脚本调用。
- 验证：`npm run typecheck`、`npm run build -w @evsir/web` 通过；本地后台模型页和评测页已登录浏览器核验，侧栏只有一个模型与评测入口、能力选择项可见。评测数据为空时页面正确显示空状态；没有触发模型或采集任务。
- 未完成：提示词版本化管理、回执/预算独立视图及含真实调用数据的模型评测交互核验仍在后续阶段。

## 2026-09-30 - 内容处理工作台对齐 EVSir

- 方向修正：AIHOT 是后台功能与数据/调度主干；EVSir 提供内容处理界面的工作路径和交互方式。此前只迁移通用外壳的理解不完整。
- 列表：新增 EVSir `/admin/articles` 内容管理流程，含内容统计、精选/待审核/草稿范围、AIHOT 处理状态、行业分类、标题/ID/URL 搜索、分页与点击进入详情。
- 详情：继续使用 AIHOT 数据显示 source、discoveries/revisions、正文状态、分阶段分析与四维评分、provider receipts、事件归组和 publication；重评/重抽/重归组/人工修正均需显式操作。
- 路由：菜单改为“内容管理”；旧 `/admin/content` 前端页面路径和内部链接已移除，管理 API 仍保持 AIHOT 的 `/api/admin/content` 契约。加载列表只查询，不会启动采集或模型任务。
- 自动化：没有修改 AIHOT worker schedules、queue 或采集/自动分析入口。
- 验证：`npm run typecheck`、`npm run build -w @evsir/web` 通过；本地管理员浏览器打开 `/admin/articles` 与 `?scope=review` 正常。当前本地数据库文章数为零，仅验证空状态和筛选路由；未运行测试套件、未调用模型或采集任务。
- 未完成：EVSir 信号管理交互映射和提示词版本管理仍待实施。

## 2026-09-30 - 图谱/脉络与趋势管理拆分

- 导航：将原单一“行业洞察”拆成“图谱/脉络”和“趋势”两个管理入口，移除旧 `/admin/intelligence` 聚合页与 API。
- 图谱/脉络：按 EVSir 的统计、列表、详情和证据钻取方式呈现 AIHOT canonical entities、共同报道关系、主题脉络与事件发展；关联内容可直接进入内容处理详情。提供显式“补建图谱索引”操作，复用 AIHOT `indexEntityGraphBacklog`，单次上限 200、要求填写原因并写审计，不调用模型。
- 趋势：按 EVSir 的搜索、列表、选中主题详情呈现近 7 日/前 7 日变化、14日日序列和关联精选内容。指标仍由 AIHOT 当前 publication/topic 标签实时计算，不增加 EVSir Trend 表。
- 自动化边界：没有修改 worker schedules、queue、自动图谱更新、事件归组或趋势计算。打开两个页面只读取数据；图谱索引补建需管理员显式确认并提交。
- 验证：`npm run typecheck` 与 `npm run build -w @evsir/web` 通过；本地已打开 `/admin/graph-threads`、`?view=threads` 和 `/admin/trends`，导航与空状态正常。本地没有公开精选关系/脉络/趋势数据，未验证非空详情；没有执行图谱补建、采集或模型调用，也未运行测试套件。

## 2026-09-30 - 大模型配置改为后台管理

- 运行时：移除 `packages/backend/src/providers/llm.ts` 的静态 `MODELS` 对象；模型请求现在从数据库 model catalog 获取供应商、实际模型 ID、JSON/视觉标志和额外请求参数，仍由同一 OpenAI-compatible adapter 调用，并继续走 receipts、budget circuit breaker 与 SelectBench。
- 管理：`/admin/models/catalog` 新增/编辑/停用/删除供应商与模型；API Key 用 `MODEL_CATALOG_ENCRYPTION_KEY` 派生的 AES-256-GCM 加密入库，GET 只返回掩码。禁止停用/删除被能力配置使用的模型或供应商；新 service 自动得到有限预算行。
- 选模：保留每项分析能力的模型选择和单独审计；下拉目录来自数据库，未配置 endpoint/key/model ID 的条目标记为未配置且不能切换。模型配置变更不在页面加载时调用模型。
- 迁移：0046 创建 `model_providers` 与 `model_catalog` 并预置 5 家 provider、9 个初始 model ID；0047 把默认模型的部署专属 model ID 留空。一次性 `npm run models:import-env` 可将旧 `.env` model provider 与能力覆盖加密迁入；当前本地 `.env` 无旧模型凭据，脚本导入 0 条。新增的本地加密 key 已留在 `.env`，未输出或写入文档。
- 运行核验：确认工作库为 `evsir2_local_20260929`；采集/模型调用安全阀关闭、活动队列数 0 后重启仅 AIHOT API/worker，未重启 web/数据库。后台供应商目录显示 5 家/9 模型，管理表单可打开；API Key 尚未设置，因此未进行真实提供商保存或模型请求。
- 验证：`npm run typecheck`、`npm run build -w @evsir/web` 通过；没有运行测试套件，也没有启动采集或 paid model call。需要保留 `MODEL_CATALOG_ENCRYPTION_KEY` 的安全备份；丢失后数据库中的供应商密钥无法解密。
- 未完成：为供应商填入真实 Key 后的模型调用/回执/预算端到端核验，提示词版本化管理与 encryption key rotation procedure。

## 2026-09-30 - 大模型供应商与模型改为后台管理

- 配置源：删除 `providers/llm.ts` 中的静态 `MODELS` 目录。新建 `model_providers`、`model_catalog` 两张表，初始迁入原 5 个供应商和 9 个预设模型；runtime 的 OpenAI-compatible adapter 从数据库解析 provider、model、请求参数和 key。
- 后台：在“模型与评测”增加“供应商与模型”分栏，可新增/编辑/停用/删除供应商和模型，设置 API Base URL、模型 ID、上下文、视觉/JSON 能力、额外参数和 token 价格。已使用模型不能停用/删除；创建新 service 同时建立默认请求预算。
- 密钥保护：供应商 API Key 以 AES-256-GCM 加密保存；列表只返回后四位掩码；审计只记配置前后状态，不记密钥。`MODEL_CATALOG_ENCRYPTION_KEY` 由 `init-env.ts` 生成，生产 API/worker 校验其 32 字节十六进制格式。
- 选模：保留 capability→model settings 和审计；选择列表实时读取 active DB catalog，未配置 API key/base URL/model ID 的项标为未配置且不可切换。旧 `.env` 模型设置只由 `scripts/import-model-config.ts` 一次性迁入，不作为 runtime fallback。
- 迁移：本地数据库 `evsir2_local_20260929` 已应用 `0046_database_model_catalog.sql`；预置 5 个 provider、9 个模型。本地 `.env` 没有旧模型 provider 配置，导入脚本返回 0 provider、0 capability overrides。已为本地 `.env` 配置独立加密主密钥（密钥未输出）。
- 验证：`npm run typecheck`、`npm run build -w @evsir/web` 通过；本地 `/admin/models/catalog` 显示供应商与模型目录，`/admin/models` 继续显示按能力切换入口。当前 provider 都未配置实际 API Key，因此没有进行保存真实凭据或模型调用；未运行测试套件。Worker 自动化/调度未修改。
- 未完成：用户需在管理页添加真实 provider key 与 model id 后才能发起模型调用；提示词版本管理及有凭据后的 worker/receipt/预算端到端验证仍待处理。

## 2026-09-30 - 判选与后台融合需求定稿

- 自动化：AIHOT worker、队列、定时调度和 publication 主链保持既有职责；后台页面只管理/干预，加载页面不触发采集或模型处理。
- 判选：保留统一 material/revision、分阶段流程、两次独立评分、receipts 与 publication gate；评分换为 EVSir importance/novelty/trend/recency 四维及 40/20/20/20 权重，最终自动发布/精选使用 EVSir 阈值。
- 信源：只对比代码定义的信源包。EVSir 与 AIHOT 当前 26 条 RSS 来源的名称和规范化 URL 全部相同；EVSir 动态数据库中未导出的来源不在本次检查范围。
- 后台：管理员认证继续使用 AIHOT；登录后的侧栏、页面布局和主要工作流改为 EVSir 风格。保留 AIHOT 的模型 capability、SelectBench、预算/回执、审计等管理能力。
- 提示词：EVSir 原后台没有提示词编辑页面；新增计划采用 EVSir 管理界面风格，保留 AIHOT prompt hash 与评测机制，并规划版本化编辑流程。
- 详细分期及验收见 `docs/plans/2026-09-30-evsir-content-admin-fusion.md`。本条为计划定稿，尚未修改判选或后台代码。

## 2026-09-29 - 阶段 6-9 导航、读者账户、订阅与 AI 分析

- 导航：全部/热点/日报命名已简化；图谱、趋势、AI 分析排在日报后；保留新闻脉络；话题领域使用 EVSir 六类图标；桌面侧栏“更多”入口已移到页脚。
- 页脚：接入 EVSir 联系、信源提报、观察清单等入口，同时保留原页脚菜单与视觉层级；订阅表单和账户订阅设置可用。
- 读者账户：新增 `reader_users`、`reader_sessions`、`reader_interests`；与管理员表和 cookie 分离。注册/登录、资料与兴趣设置、密码修改、退出、收藏导入/导出、观察清单均落在 API/数据库。
- 安全：密码使用 scrypt；会话 cookie 保存随机令牌，数据库只存令牌哈希；有 CSRF/同源校验、注册登录/订阅限速；不复用 EVSir 的本地默认 JWT 密钥。
- 邮件：新增待处理/已启用/退订状态与不可猜测管理令牌。可选同步 Beehiiv 的订阅和退订 API；没有凭据时清楚显示订阅待处理，不伪称投递成功。
- AI 分析：新增 `/intelligence` 与读者历史；只在用户提交问题时查询精选、图谱、主题趋势/脉络并调用模型；经现有 receipts、预算熔断和 `MODEL_CALLS_ENABLED`，返回可核对引用。
- 迁移：新增 `0040_reader_accounts.sql`、`0041_reader_analyst.sql`、`0042_reader_watchlists.sql`。尚未在隔离数据库执行本组迁移，也未对 Beehiiv、模型或生产发起请求。
- 验证：`npm run typecheck` 通过；未运行测试或构建。外部服务、UI 浏览器和生产行为未验证。
- 未决：读者付费等级、Paddle 和 AI 分析付费墙等待产品范围确认；当前 AI 分析对登录读者开放。

## 2026-09-29 - 登录与注册页按 EVSir 原版移植

- 页面：移植 EVSir 的分屏登录/注册页、猎隼视频与海报、原文案和字段样式；注册成功后仍可进入资料完善，也可跳过。
- 功能：沿用邮箱/密码校验、成功后的首页跳转、个人资料和六类兴趣保存；表单继续调用 `/api/auth/register`、`/api/auth/login`、`/api/auth/profile`。
- 会话：沿用 `evsir_user_session`、EVSir JWT claims 和 scrypt 密码格式；新增独立且必填的 `USER_SESSION_SECRET`，服务端保留哈希会话记录以支持注销撤销。管理员退出地址移至 `/api/admin/auth/logout`，读者接口使用 EVSir `/api/auth/logout`。
- 验证：`npm run typecheck` 与 `npm run build -w @evsir/web` 通过；本地 `/sign-in`、`/sign-up` SSR 均为 200，`/api/health` 为 200、未登录 `/api/auth/me` 返回 `{user:null}`、空邮箱注册返回 400；管理员 GET `/api/auth/login` 仍重定向到后台登录页。
- 数据边界：仅使用本地 `evsir2_local_20260929`；确认 `0043_reader_chinese_id.sql` 已应用且资料字段存在。未提交有效注册或登录请求、未创建测试账号，也未调用外部服务或生产环境。

## 2026-09-29 - 修复注册资料保存并增加认证页返回链接

- 根因：资料保存时 `readerPrincipal` 读取 `reader_users.chinese_id`，当时本地库尚未应用 `0043_reader_chinese_id.sql`，API 因缺列返回 503。迁移已在本地库应用。
- 验证：经本地 Web 代理执行一次临时注册、资料 PATCH、`/api/auth/me` 回读和注销；各接口均为 200，资料及两项兴趣均持久化，临时账号和会话已清理。
- 返回链接：登录、注册及注册后的资料步骤顶部显示“返回上一页”；目标限于站内路径，登录/注册互相切换时保留来源页参数。SSR 已核对 `/graph?q=汽车` 返回地址正确。
- 构建与类型：`npm run typecheck` 与 `npm run build -w @evsir/web` 均通过；登录与注册来源参数 SSR 已核验。

## 2026-09-29 - 个人中心显示名称同步到顶栏

- 复现：个人中心设置保存成功后，`/api/auth/me` 返回了新 `name`，但旧 `chineseId` 仍存在；前端优先取 `chineseId`，同时保存完成后未刷新 ReaderContext，因此顶栏继续显示旧值/邮箱。
- 修复：顶栏身份只从 `name` 读取显示名称；个人资料保存成功后刷新 ReaderContext。空显示名称时由顶栏按既有行为回退到邮箱。
- 验证：本地临时账户复现保存前后 API 字段差异，临时账户已清理；`npm run typecheck` 与 `npm run build -w @evsir/web` 通过。生产服务未连接。

## 2026-09-29 - 本地后台 500 恢复

- 根因：本地只运行了 Web 与 API，worker 未启动；后台“运行”查询 `pgboss.job` 时该表尚未由 pg-boss 初始化，API 返回 500、Web 显示 503。
- 修复：启动 `npm run dev:worker`。当前 `.env` 中采集和模型调用安全阀关闭，外发配置未启用；worker 初始化队列 schema 后，后台运行页已正常显示，worker 心跳和空队列可见。
- 验证：首页 `/`、管理员登录页 SSR 均为 200；后台 `/admin/runs` 经浏览器验证正常；`pgboss.job` 已存在。仅本地服务与本地数据库，未访问生产环境。
- 登录 URL 中残留的 `error=unset` 是设置管理员密码前的旧查询参数；API 当前 `/api/auth/options` 报告 `password: true`。

## 2026-09-29 - 首页与页脚布局按截图细化

- 侧栏：将“话题领域”与“情报”主菜单拆开，固定在侧栏下方，中间由可伸缩留白分隔。
- 内容区：移除首页和全部动态页顶部重复的分类 tab；分类筛选由左侧话题领域承担，全部动态页仍保留单独的“一手来源”切换。
- 邮件订阅：从全站页脚移到首页右侧“主题索引”下方；较窄布局在首页内容末尾显示。
- 页脚：保留品牌说明、版权和摘要说明；移除“EVSir/更多”分组标题及其横线，只保留截图中的 8 个链接，更新“关于”为“关于我们”、“反馈”为“问题反馈”，统一排成靠右的两列四行。
- 验证：`npm run typecheck`、`npm run build -w @evsir/web` 通过；本地 `/` 与 `/all` SSR 均返回 200，HTML 不再渲染顶部分类 tab，页脚链接名已更新。

## 2026-09-29 - 确定融合方向与阶段计划

- 决策：直接在当前项目目录开发；保留采集、精选、发布和运营能力；迁移 EVSir 前端视觉、实体图谱、新闻脉络与趋势。
- 边界：EVSir 原目录只读；不访问生产服务或数据库；外部采集、付费模型和消息推送保持关闭。
- 文档：建立项目说明、技术栈、开发记录、踩坑、SOP、复盘和融合计划。

## 2026-09-29 - 阶段 1 行业与身份配置

- 已改：站点身份、汽车行业分类、主题、26 条 EVSir 精选信源、提示词、日报报头和图标。
- 已改：关闭模型榜与重置监控，默认 RSSHub 路由加入 Compose；双重评分、分级门槛与预算回执逻辑保留。
- 决策：精选门槛数字暂时保留；当前门槛未用汽车样本校准，不能作为最终上线参数。
- 对外合同：MCP 工具前缀使用 `evsir`；公开内容链接字段从旧站专用名改为通用 `site`。
- 数据安全：Compose 项目使用 `evsir2` 独立命名空间和新卷；旧卷未删除、未挂载、未迁移。
- 验证：`npm run typecheck` 通过；后端 128 项测试、Web 11 项测试、Web 构建通过；隔离测试库迁移和种子得到 30 个主题、26 个信源。
- 边界：精选门槛尚未用 EVSir 样本校准；未启动服务或连接生产环境。
- 当时的下一阶段：迁移 EVSir 前端色彩、方角样式和响应式页面布局；已在下面的阶段 2 记录完成。

## 2026-09-29 - 阶段 2 公开端样式与布局

- 已改：只在公开 shell 内套用 EVSir 色彩、方角、字体和页面宽度；AIHot 管理控制台 token 保持不变。
- 已改：桌面日期/搜索头部、分类侧栏、精选与动态内容区、首页趋势/主题信息栏；移动“更多”加入洞察入口。
- 路由：移除汽车产品不使用的模型榜、Codex 重置监控 Web 页面和管理页；对应后端可选 API 保持关闭。
- 修复：SSR 与浏览器曾使用不同站点 origin，造成 JSON-LD 首屏水合警告；客户端改读服务端输出的 canonical origin，重载预览后警告消失。
- 验证：本地干净预览检查首页与空数据页；浅色和深色外观均正常。

## 2026-09-29 - 阶段 3/4 图谱、脉络和趋势

- 数据：新增 `0039_entity_graph.sql`，建立实体词典、文章提及、同篇共同报道关系和可续跑索引标记。
- 自动同步：发布事务按 publication 标签重建图谱证据；内容诊断的人工标签覆盖会同步增删主体关系；初始化种子负责存量补索引。
- 脉络：按现有主题串联 AIHot stories；未归组文章显示为单篇，不复制第二套事件聚类。
- 趋势：汇总可见精选的 14 个北京时间日活动量，比较最近 7 日与前 7 日；不调用模型、不输出预测。
- 页面/API：新增 `/graph`、`/threads`、`/trends` 及详情页；桌面侧栏、移动“更多”和首页信息栏已接入。
- 管理：新增后台行业洞察只读总览，可查看主体、公开关系、索引积压、脉络和趋势；无登录无法访问。
- 验证：空白隔离库从迁移和种子开始通过；`npm run typecheck`、后端 129/129、Web 11/11、`npm run build -w @evsir/web` 全部通过；API smoke 返回图谱/脉络/趋势 200 空集合和主题 30 条；本地界面验证三类空状态。
- 边界：EVSir premium AI 趋势报告/前瞻未移植；没有连接生产服务、采集器、付费模型或推送服务。
## 2026-10-03 - EVSir 2.0 生产部署与本地数据同步

- 生产部署：`/opt/evsir2`，站点 `https://evsir.vip`；沿用 Nginx TLS/upstream，Web 绑定 `127.0.0.1:3001`。Compose 项目、网络、PostgreSQL 17 卷和 `/data` 卷均使用 `evsir2` 命名空间；Deepulse 容器和卷未改动。
- 数据：旧版 `evsir_postgres_data` 已按用户授权删除。将本地 EVSir 2.0 的 `public` 逻辑快照从 PostgreSQL 14.22 恢复到全新的 PostgreSQL 17 数据卷，并同步 `.data` 图片/海报缓存。恢复时显式安装 `pg_trgm`，跳过归档内 PostgreSQL 默认 `public` schema 声明；所有恢复在单事务内完成。重新运行迁移和种子后，59 项迁移均已是最新。
- 回滚材料：本地快照保留在服务器 `/opt/evsir2/evsir2-public.dump`，文件权限为 600；生产 `.env` 同样为 600。快照只作为恢复点，不是旧版 EVSir 数据卷。
- 快照行数：articles 1,054、publications 619、sources 29、entities 42、stories 144、reports 5、reader_users 1、model_providers 6、model_catalog 9。只清空了迁移快照中的 `admin_sessions` 与 `reader_sessions`，强制生产重新登录。
- 打包修正：macOS 归档元数据 `._*.sql` 曾被迁移器误认为 SQL 文件，触发 PostgreSQL 协议错误；迁移器现显式跳过 `._` 文件，`.dockerignore` 排除 AppleDouble 与 `.DS_Store`。构建镜像使用可覆盖 Node 镜像地址及 Debian/npm 镜像参数。
- 运行验证：PostgreSQL 17 healthy，API `/api/health` 返回 `ok/db=ok`，站点、后台登录、动态、热点、图谱、日报、AI 页面及 HTTPS 均返回 200；首页洞察 API 返回 5 条趋势、7 个主题、5 个热点，RSSHub 内部健康检查通过。Worker 已启动并注册 21 个计划任务。
- 首轮自动任务观察（部署后约 30 分钟）：fetch_runs 4 成功/2 失败；DashScope 回执含 11 completed、3 received、3 failed，其中失败集中在 `structure_article` 响应解析。Worker 正常运行，但首轮采集/结构抽取不应描述为全数成功。
- 支付与邮件边界：同步到生产的 Paddle 配置仍为 disabled 且缺少 webhook secret；Beehiiv 凭据未设置，邮件订阅不会投递。没有在生产开启支付。
- 代码核验：根 `npm run typecheck` 通过；Docker Web production build 通过。未运行自动化测试套件。

## 2026-10-03 - 首页头条恢复与精选列表样式

- 现状：头条组件和人工头条 API 仍在；本地当天没有人工设置的头条记录，首页接口返回 `headline: null`，所以原来的条件渲染隐藏了整个模块。
- 展示：未设置人工头条时，首页从当前未筛选的精选流选第一条已精选内容作预览头条；人工头条仍优先。头条保留在精选区顶部，精选时间线继续显示其余内容。
- 列表状态：Timeline 会从 session 快照恢复历史卡片；加入当前头条排除 ID，避免旧快照把头条文章重新放回精选列表导致重复。只在首页精选列表使用常规字重，其他列表样式不变。
- 样式：首页热点卡片的 radial 背景从 `--hot-soft` 红色系改为 `--accent-soft` 青蓝主题色。
- 本地验证：Web typecheck 通过；`/` 返回 200，SSR 有头条、精选卡片列表不重复头条、首条精选标题为常规字重，渐变引用 `--accent-soft`；本地浏览器 accessibility tree 确认头条在精选列表前且列表保留。未触达生产。

## 2026-10-03 - 发布首页头条与精选样式到生产

- 只更新 Web 源码/镜像并重建 `evsir2-web`；没有同步 `.env`、数据库快照或 `.data`，没有重启 API/Worker，也没有运行 setup/migration。
- 生产验证：HTTPS 首页头条可见且未重复出现在下方精选流；精选标题为常规字重，热点卡片渐变使用青蓝主题色。`/`、`/all`、`/hot`、`/graph`、`/daily`、`/admin/login` 均返回 200，`/api/health` 为 ok/db=ok。
- `evsir2_db` 与 `evsir2_data` 的创建时间未变；API、Worker、RSSHub、PostgreSQL 持续运行。Worker 继续采集，检查时数据库文章/发布数由 1,056/622 增至 1,063/627。
- 本地 Web typecheck 和服务器 Docker production build 通过；未运行自动化测试套件。

## 2026-10-03 - 移动端新闻列表布局

- 所有使用 `FeedItem` 的精选、全部和实体主题新闻列表，移动端标题占满内容宽度；摘要与缩略图排在标题下方。缩略图保持 4:3，约 118×89px（较此前 148×111px 缩小约 20%）；摘要统一最多三行并由 line-clamp 省略。
- `TimelineSlot` 在移动端改为发布时间在上、新闻内容在下，二者左边缘对齐；桌面时间轴网格不变。
- 本次第 4 项按 `/all` 当前标题样式统一精选标题，精选不再单独使用常规字重；时间轴标题在精选和全部页共用相同字重。
- 本地 SSR `/` 与 `/all` 返回 200；页面标记确认移动端单列时间轴、118×89 缩略图、三行摘要，精选与全部标题都使用相同样式。Web typecheck 通过；未触达生产或运行自动化测试。

## 2026-10-03 - 修复生产分享海报的缺失字形

- 根因：海报 logo 与文章标题使用内嵌 SVG `<text>`，依赖容器里的 Georgia/系统中文衬线字体；生产镜像没有这些字体，因此浏览器获得的 PNG 出现方框字。摘要等 Satori 字体文字正常。
- 实现：将 logo 和逐行标题改为 Satori 文本路径；项目随附 OFL 许可的 Noto Serif SC 400/700 静态子集字体，后端显式加载并保留 logo 常规、标题 700 字重。海报模板与预览查询版本统一为 `poster-2026-10-03.2`，由内容 ETag 生成新缓存，不删除旧 `.data/ogcache` 文件。
- 验证：根 `npm run typecheck`、Web production build 通过；本地新 PNG 正常。生产 `/og/posters/...png?v=poster-2026-10-03.2` 返回 200 PNG，logo 区域亮字像素由旧图 108 增至 1,878，中文标题也能正常显示；首页、详情页、API health 均返回 200，DB health 为 ok。
- 部署边界：仅重建并更新 API、Web 容器；没有重启 Worker、RSSHub、PostgreSQL，没有运行 setup/migration。`evsir2_db` 与 `evsir2_data` 创建时间未变；Worker 容器 ID、镜像和启动时间未变。海报字体以 OFL 声明随代码分发。

## 2026-10-03 - 发布移动端列表与海报修订

- 移动端：部署共享 `FeedItem`/`TimelineSlot` 调整，精选、全部和实体主题列表均标题全宽、时间与内容左对齐，摘要和缩略图排在标题下；118×89px 4:3 缩略图，摘要最多三行。生产 `/all` SSR 已包含单列时间轴、缩略图尺寸与行数对应的 class。
- 海报：logo 使用 Noto Serif SC 700 字重；二维码按当前文章 ID 构造规范文章详情 URL `new URL('/items/{id}', config.siteUrl)`，模板版本升至 `poster-2026-10-03.3`。
- 验证：根 typecheck 和 Web production build 通过；生产首页、`/all`、文章详情与 API health 为 200；生产 PNG 正常，解码二维码得到 `https://evsir.vip/items/is9dwybh3ija3w7jm4qub78y8`。生产浏览器页面可访问，移动布局服务端标记已更新。
- 部署边界：只更新 API/Web；`evsir2_db`、`evsir2_data` 创建时间不变，Worker 容器 ID、镜像与启动时间不变，未运行数据库迁移或自动化测试，Deepulse 未触及。本轮以 production SSR class 与输出 PNG 解码核验，未做真实手机设备截图。

## 2026-10-03 - 热点与日报分享收藏（仅本地）

- 热点榜每个排名卡片和事件详情加入分享/收藏控件，分享复用文章详情的微信好友、朋友圈海报和复制链接面板；海报保留排名、状态、趋势百分比、24小时热度图、摘要、最新进展、来源/参与者、热度指数和二维码。
- 日报详情在“汽车日报”报头旁加入同一分享/收藏控件，仅日报启用；海报按日报头部、期号、数据指标、头条/概要和今日看点排版，二维码指向当前日报详情。
- 新增 `reader_resource_bookmarks`，以会员账户持久化热点事件和日报收藏；`/bookmarks` 展示文章/事件/日报收藏，并更新导入导出格式和后台会员收藏计数。`0063_reader_resource_bookmarks.sql` 已仅应用至本地 `127.0.0.1:5432/evsir2`。
- 两类海报共享用户提供的蓝调城市电动车背景图，使用 1080×1440 PNG 与本机 `.data/ogcache`。生成海报 API 对两个详情路由分别扫码解码为本地 `/story/{id}`、`/daily/{date}`。
- 验证：root typecheck、Web production build 通过；本地热点列表、故事详情、日报详情与站点/数据 API 正常响应，页面可见分享与收藏入口；海报均为 1080×1440，二维码可解码。未运行测试套件；未更新生产。当前无登录会话，已验证收藏写 API 的访客请求返回 401，尚未用已登录账户实测收藏入库/跨页同步。

## 2026-10-03 - 热点分享海报加长与字标微调（仅本地）

- 热点故事海报由 1080×1440 增至 1080×1680，并将分享预览比例同步为 9:14，给长标题/摘要留出空间，完整显示底部二维码。日报海报仍为 1080×1440。
- 图表标题、峰值和时间标注各加大 1px；左上角去掉“EVSir 2.0”，改为衬线字标“EVSir · 热点追踪”。模板缓存版本升至 `content-poster-2026-10-03.3`。
- 验证：本地故事 PNG 为 1080×1680，二维码可解码至对应 `/story/{publicId}`；根 typecheck 和 Web production build 通过。未运行测试套件；未更新生产。

## 2026-10-03 - 热点海报字重与版面强化（仅本地）

- 热点专用背景从原 941×1672 PNG 派生为 720×1279 JPEG（约 1.8 MB 降至 125 KB），日报仍保留原始背景资源；纵版海报画布尺寸不变。缓存/预览版本升至 `content-poster-2026-10-03.4`。
- EVSir 字标升至 48px，标题 50→56px，摘要 25→28px；最新进展改为更大的深色卡片并加青色边线。来源与参与者改在浅色信息条中展示，热度指数移入右侧高对比色块并放大。
- 验证：typecheck 与 Web production build 通过；本地热点海报仍为 1080×1680，二维码可解码到 `/story/{publicId}`，底部二维码完整显示。仅本地修改，未发布生产。

## 2026-10-03 - 分享与海报弹窗改为方角（仅本地）

- SharePanel 与 PosterSheet 的弹窗主体统一使用 0 圆角，移除移动端上边缘与桌面端卡片圆角；弹窗内的操作卡片、按钮和海报预览样式保持不变。
- 验证：根 `npm run typecheck` 与 `npm run build -w @evsir/web` 通过；本地热点页实测分享与海报弹窗主体的 computed `border-radius` 均为 `0px`，且可正常切换打开。未运行自动化测试，未更新生产。

## 2026-10-03 - 分享海报预览图框改为方角（仅本地）

- 新闻、日报、热点共用的海报弹窗中，海报图片预览框改为 0 圆角；弹窗主体、操作按钮此前已统一为方角。
- 验证：Web typecheck 与 production build 通过；本地日报海报预览框 computed `border-radius` 为 `0px`，图片完整显示。未运行自动化测试，未更新生产。

## 2026-10-03 - 新闻分享海报背景缩至 720px（仅本地）

- 新闻文章海报背景从原 941×1672 PNG 等比缩小为 720×1279 JPEG，约 148 KB；poster 模板版本升至 `poster-2026-10-03.4`，预览 URL 更新以绕过旧缓存。输出海报仍为 1080×1440。
- 验证：根 typecheck、Web production build 通过；本地新闻分享弹窗生成海报请求 `.4` 版本并加载 1080×1440 PNG。未运行自动化测试，未更新生产。

## 2026-10-03 - 日报分享海报资源与按钮调整（仅本地）

- 日报海报背景从原 941×1672 PNG 等比生成 720×1279 JPEG，约 115 KB；日报字标 `EVSir` 增加在“汽车日报”标题上方，现有 `EVSIR 2.0` 副标保留。
- 海报模板版本升至 `content-poster-2026-10-03.5`，日报/热点预览 URL 同步更新，避免继续命中旧缓存；日报海报保存、分享按钮改为方角，热点海报按钮保持原样。
- 验证：根 `npm run typecheck` 与 Web production build 通过；本地日报海报实际返回 1080×1440 PNG，预览可见 EVSir 字标，保存/分享按钮 computed `border-radius` 均为 `0px`。未运行自动化测试，未更新生产。

## 2026-10-03 - 分享内容卡、分享入口与海报按钮方角（仅本地）

- 复用 `SharePanel` 的新闻、日报和热点分享面板中，摘要卡与微信好友、朋友圈、生成海报、复制链接四个入口统一改为方角；海报保存图片/分享按钮也统一改为方角。
- 验证：根 typecheck、Web production build 通过；本地日报分享面板的摘要卡与四个入口 computed `border-radius` 均为 `0px`，海报两个操作按钮同为 `0px`。未运行自动化测试，未更新生产。

## 2026-10-03 - 发布分享、收藏与海报更新到生产

- 更新文章、热点故事与日报的分享体验；分享面板摘要卡和四个入口、海报预览框与保存/分享按钮统一方角。热点与日报收藏功能一并发布。
- 新闻、热点、日报海报背景均使用 720px 等比资源；模板版本分别为 `poster-2026-10-03.4` 和 `content-poster-2026-10-03.5`。日报品牌字标 `EVSir` 位于“汽车日报”上方，保留原 `EVSIR 2.0` 副标。
- 生产仅应用 `0063_reader_resource_bookmarks.sql`，迁移前文章/发布/信源/故事/日报/读者数量为 1143/704/29/154/6/1；迁移种子未新增信源或图谱索引。没有用本地数据库覆盖生产数据，没有同步本地 `.env` 或 `.data`。
- 部署前备份：数据库 `/opt/evsir2/rollback/evsir2-db-before-20261003T050442Z.dump`（600）；代码 `/opt/evsir2/rollback/evsir2-source-before-20261003T050546Z.tar.gz`（600）；旧镜像保留在 `evsir2-app:rollback-20261003T050546Z`。生产 `.env` 未变。
- 只重建并替换 `evsir2-api`、`evsir2-worker`、`evsir2-web`；PostgreSQL、RSSHub、`evsir2_db` 与 `evsir2_data` 均未重建，Deepulse 容器保持运行。Worker 启动且数据库中仍注册 21 个计划任务。
- 验证：根 typecheck 与 Web production build 通过；生产首页、全部、热点、日报、新闻详情、收藏页、后台登录均 HTTP 200，`/api/health` 返回 `ok/db=ok`。生产新闻/热点/日报海报分别为 1080×1440、1080×1680、1080×1440 PNG；三类海报与分享面板在生产浏览器中正常加载，方角元素计算半径为 `0px`。
- 未运行自动化测试套件；登录会员的收藏新增/取消未用真实会员会话做端到端测试。

## 2026-10-03 - SocialData 生产密钥配置与镜像备份清理

- 按用户确认将 SocialData Key 写入生产 `/opt/evsir2/.env` 的 `SOCIALDATA_API_KEY`，权限保持 600；API 与 Worker 已重启。没有输出或记录密钥值，也没有发起付费 SocialData 请求。
- 密钥刚配置时生产启用 X 信源数为 0，Codex X 监控 feature 关闭；本次账号接入后，生产已有 12 个启用的 `x_search` 信源。Worker 计划任务仍为 21 个。
- 检查发现首次发布镜像构建上下文包含了 `/opt/evsir2/rollback` 备份目录。立即在 `.dockerignore` 排除 `/rollback/`、`*.dump` 和 `*.sql.gz`，重新构建并替换 API/Worker/Web；确认三个容器内无 `/app/rollback` 或 `/app/.env`，并定点移除首轮含备份的旧镜像引用与 BuildKit 缓存层。受限权限的主机备份仍保留。
- 修复后生产主要页面均 HTTP 200，API DB health 为 ok；新闻/热点/日报海报可正常生成。数据库、RSSHub、Deepulse 和数据卷未重建。

## 2026-10-03 - 12 个 X 账号信源加入生产

- 在 `industry/sources.json` 新增 `evsir-source-030` 至 `evsir-source-041`：Automotive_News、Jalopnik、InsideEVs、ElectrekCo、EVObsession、CleanTechnica、TheEVUniverse、TroyTeslike、flyin4、MarkPJirsch、TuLeEV、BradMunchen。均使用现有 SocialData `x_search`，查询最新原创帖（排除回复），启用 `T2/editorial`，初始间隔 30 分钟，站内与对外全文均关闭。
- 通过生产管理员 API 创建，来源变更写入 12 条审计记录；生产信源总数 41，启用 X 信源 12。Worker 采集开关开启且 `COLLECT_KINDS` 包含 `x_search`，SocialData 凭据存在。
- 生产请求预算为 10/分钟、100/小时、1000/天。Worker 自动首轮已完成 9 个账号的首次搜索，3 个仍待后续调度；近 10 分钟回执记录 10 次 SocialData 调用，估算费用约 USD 0.0322。没有手动预览或抓取。
- 验证：本地 JSON 可解析，12 条配置通过信源配置校验；生产数据库核对了全部账号、启用状态、等级、调度字段、预算与审计记录。尚未核验完整内容/精选结果，也没有运行测试套件。

## 2026-10-03 - 来源媒体头像恢复圆形（仅本地）

- 全站方角规则曾覆盖了 `SourceAvatar` 的 `rounded-full`，使来源图标和热点头像堆叠外框呈方形。为头像本体与堆叠外框增加局部圆形例外，保留原尺寸、图像裁剪和颜色。
- 验证：本地首页与热点/详情页可热更新预览；未运行测试套件，未更新生产。

## 2026-10-03 - 来源媒体标识替换字母占位（仅本地）

- 使用来源官网声明的 favicon/触屏图标，并按账号已采集 X 帖子的 profile image 设置来源图标；`industry/sources.json` 的 41 个条目现在都含图标 URL 或 X 品牌标记回退。新建数据库时由 `scripts/seed.ts` 一并写入 `icon_url`。
- 本地数据库 29/29 个现存媒体来源已有图标。为懂车帝与极客公园增加了裁切后的方形品牌图标；X 头像匹配改为按 source_id，并在没有文章的情况下复用成功采集回执中的头像。没有可用账号头像的 X 来源使用 X 标记，不再显示字母。
- 图片代理支持站内 `/source-icons/` 资产；修复把 PNG 数据错误标成 `image/x-icon` 时的解析，以正确读取盖世汽车图标。
- 验证：本地首页和热点卡片已显示媒体图标，来源头像保持圆形；`npm run typecheck` 通过，主页与 `/source-icons/x.svg` 返回 HTTP 200。未运行测试套件，未修改生产数据库或部署生产。

## 2026-10-03 - 信源媒体 Logo 部署到生产

- 将来源官网图标、X 账号头像映射、圆形头像样式、图片代理的站内图标支持及 3 个本地图标资源部署到生产。生产 41 个信源中，38 个有媒体 Logo/头像，3 个没有已采集头像的 X 账号使用 X 标志回退；数据库只更新 `sources.icon_url`。
- 部署前备份：数据库 `/opt/evsir2/rollback/evsir2-db-before-logos-20261003T101746Z.dump`、代码 `/opt/evsir2/rollback/evsir2-source-before-logos-20261003T101746Z.tar.gz`，文件权限均为 600；旧镜像保留为 `evsir2-app:rollback-logos-20261003T101746Z`（`sha256:82ec24b885db3a669db680776819a33fe7d255aac94e34fdbc695b83548c002c`）。
- 使用部署文档指定的镜像源完成生产 Docker 构建。只重建并替换 API、Worker、Web；未运行 setup、迁移或 seed。PostgreSQL、RSSHub、`evsir2_db`、`evsir2_data`、Deepulse 均未重建或重启。
- 验证：生产首页、`/all`、`/hot`、X SVG、懂车帝/极客公园 WebP 资源及 `/api/health` 均返回 200；健康接口 `ok=true, db=ok`；生产信源为 41 条、38 条带图标、3 个 X 回退；Worker 定时任务仍为 21 个。容器日志未发现启动错误。未运行自动化测试套件。

## 2026-10-04 - 发布热点海报来源 Logo 与新版缓存

- 热点海报新增真实来源头像/Logo，并在无可用头像时使用 X 标志或来源首字；更新海报品牌字样为“电仕 EVSir”。海报生成版本与前端预览缓存统一升至 `content-poster-2026-10-04.2`，确保不再复用旧图。
- 部署前备份：数据库 `/opt/evsir2/rollback/evsir2-db-before-hot-poster-20261004T115927Z.dump`、代码 `/opt/evsir2/rollback/evsir2-source-before-hot-poster-20261004T115927Z.tar.gz`，权限均为 600；旧镜像 `evsir2-app:rollback-hot-poster-20261004T115927Z`。
- 只重建并替换 API、Web。没有运行迁移/seed；Worker、PostgreSQL、RSSHub、`evsir2_db`、`evsir2_data`、Deepulse 未重启。海报背景与来源图标资源已在线，无需复制。
- 验证：全仓 TypeScript 类型检查、生产 Docker Web 构建通过；生产 `/`、`/hot`、`/api/health` 为 200，健康接口 `ok=true, db=ok`。实际请求热点海报端点返回 PNG，尺寸 1080×1680，版本 ETag 为 `content-poster-afdcd5ff2d1b8b0438e38e3e`。未运行自动化测试套件。

## 2026-10-04 - 热点海报来源 Logo 叠放（仅本地）

- 热点海报的媒体圆形 Logo 改为彼此重叠 10px，增加浅色描边和逐层 z-index，保持头像堆叠清晰；后端生成版本与前端预览 URL 同步升至 `content-poster-2026-10-04.3`，避免命中旧海报缓存。
- 验证：根 TypeScript 类型检查和 Web production build 通过；本地 API/Web 预览已启动，仅启动 API 与 Web、未启动 Worker；本地热点海报实际生成 1080×1680 PNG，目视确认头像叠放效果。未运行自动化测试、未部署生产。

## 2026-10-04 - 发布热点海报媒体 Logo 叠放

- 热点海报来源圆形 Logo/头像交叠 10px，增加浅色描边并逐层设置 z-index；海报生成与前端缓存版本为 `content-poster-2026-10-04.3`。
- 部署前备份：数据库 `/opt/evsir2/rollback/evsir2-db-before-avatar-stack-20261004T124047Z.dump`、代码 `/opt/evsir2/rollback/evsir2-source-before-avatar-stack-20261004T124047Z.tar.gz`（权限均为 600）；旧镜像 `evsir2-app:rollback-avatar-stack-20261004T124047Z`。
- 只更新 API、Web；未运行迁移或 seed。Worker、PostgreSQL、RSSHub、数据卷和 Deepulse 未重启。
- 验证：生产构建前根类型检查通过；线上首页、热点页、API health 均 200；热点海报端点返回 1080×1680 PNG，线上海报已实际生成并目视确认来源头像叠放。未运行自动化测试。

## 2026-10-05 - 修复图谱仅有公司实体

- 根因：EVSir 2.0 的 structure 提示词只允许分类/主题标签和公司主体；图谱同步只从 `entity:<id>` 标签建提及，`seedEntities` 又将行业主体统一设为 company。原 EVSir 则把四类结构化标签以及 people/technologies 实体一并投影到图谱。API 类型过滤与 GraphView 支持五类，本身不是断点。
- 修复：把 product、technology、person、event 纳入现有 `structure_article` 单次结构抽取，规范化并生成稳定的类型 ID；发布投影写入实体引用，索引与重建读取持久化的 `graphEntities`，按同篇精选证据生成关系。没有新增模型调用阶段或数据库迁移。
- 验证：本地 API 网络查询曾复现 company 30 节点/55 关系，其余四类均为 0；图谱同步事务回滚诊断验证五类实体可生成并形成 10 条共现边；结构规范化验证写出四种类型引用。根 typecheck 与 Web production build 通过。没有运行测试套件或触达生产。
- 历史数据边界：本地 111 篇当前可见精选的历史 analysis output 尚无 `graphEntities`。尝试 1 篇走正常分析流水线时，DashScope 在预筛阶段返回 403 `Free quota exhausted`，未提交新 analysis/publication；因此尚未回填旧精选。额度恢复后可走正常 AI/receipt/budget 路径补算。

## 2026-10-05 - 发布图谱多类型实体抽取到生产

- 发布 EVSir 原版实体抽取对照修复：现有 structure 模型阶段输出产品、技术、人物、事件类型化实体，发布投影写入稳定 `entity:<id>` 引用，图谱索引/重建从已存分析结果恢复类型与同篇关系。没有新增模型调用阶段或数据库迁移。
- 部署前备份：`/opt/evsir2/rollback/evsir2-db-before-graph-entities-20261005T070911Z.dump`、`/opt/evsir2/rollback/evsir2-source-before-graph-entities-20261005T070911Z.tar.gz`（权限 600）；旧镜像 `evsir2-app:rollback-graph-entities-20261005T070911Z`。
- 只更新并启动 API、Worker，未运行 setup/migration/seed；Web 未改动且未重启。PostgreSQL、RSSHub、数据卷与 Deepulse 未重启。Worker 已启动，计划任务仍为 21 个。
- 验证：本地 typecheck、Web production build 通过；生产首页、`/graph` 和 API health HTTP 200。未运行自动化测试，未手动发出模型请求。
- 历史数据边界：生产目前 42 个 graph entity 全为 company，117 篇已精选内容没有新版 `graphEntities` 结构。此发布只影响后续新分析/经新版提示词重跑的内容，没有触发历史补算；历史填充仍需模型请求及可用额度。

## 2026-10-05 - 发布主站 Title 修改与后台表格宽度排版优化

- 主站 Title：在 `industry/site.ts` 将 `homeTitle` 调整为 `EVSir·电仕汽车情报分析平台`。
- 后台 UI 优化：
  - `apps/web/app/features/admin/ui.tsx`：`DataTable` 组件去除硬编码 `min-w-[640px]`，支持自定义 `minWidth`（默认 `0`）与 `tableClassName`，容器支持自适应布局。
  - `apps/web/app/routes/admin/models.tsx`：合并“模型与用途”列，设置紧凑列宽并优化换行，彻底消除无谓的横向滚动。
  - `apps/web/app/routes/admin/settings.tsx`：为通知目的地及预算上限表格设置精准列宽分配，消除右端操作列溢出与空隙。
  - `apps/web/app/routes/admin/audit.tsx`：分配时间、操作、对象等列的紧凑宽度，长原因与变更详情自动换行，列表右侧完全对齐。
  - `apps/web/app/routes/admin/runs.tsx`：全面精简队列、定时任务、回执、投递、信源及外部上报各表格宽度与折行，解决小屏和不同缩放下的溢出。
- 生产备份：
  - 数据库：`/opt/evsir2/rollback/evsir2-db-before-ui-title-20261005T111617Z.dump`（权限 600）。
  - 代码源码：`/opt/evsir2/rollback/evsir2-source-before-ui-title-20261005T111617Z.tar.gz`（权限 600）。
  - 回滚镜像：`evsir2-app:rollback-ui-title-20261005T111617Z`。
- 构建与部署：
  - 使用国内镜像源重新构建 `evsir2-app` 镜像；
  - 重启 `web`、`api`、`worker` 容器。
- 验证：生产首页 title 正确返回 `<title>EVSir·电仕汽车情报分析平台</title>`；`/api/health` 正常返回 `ok: true, db: "ok"`；各页面路由返回 HTTP 200/302。

