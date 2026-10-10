# 架构

```mermaid
flowchart LR
  S["信源<br/>RSS · 网页 · JSON · X · 公众号 · 外部推送"] --> C["采集<br/>判重 · 抓原文"]
  C --> J["判断与写作<br/>预筛 · 评分 · 标题摘要 · 结构化"]
  J --> G["归组<br/>事件 · 热度 · 综述"]
  J --> P["公开读取层<br/>publication/"]
  G --> P
  P --> E["实体证据索引<br/>主体 · 提及 · 同篇关系"]
  P --> I["行业洞察查询<br/>主题脉络 · 14日精选走势"]
  E --> I
  P --> R["日报 · 周报 · 月报"]
  P --> U["读者账户<br/>收藏 · 观察清单 · AI 分析历史"]
  P --> O["网页 · RSS · API v1 · MCP · llms.txt · 站点地图 · 分享图"]
  I --> O
```

## 三个进程

| 进程 | 位置 | 做什么 |
|---|---|---|
| api | `apps/api/` | Fastify。网站自用接口（`/api/site/`）、公开 API（`/api/v1/`）、RSS、MCP、后台接口、图片代理、分享图 |
| worker | `apps/worker/` | pg-boss 任务队列和定时任务：抓信源、调模型、归组、热度、日报、告警、清理 |
| web | `apps/web/` | React Router 服务端渲染的网页。只通过 HTTP 读 api，不碰数据库 |

业务代码都在 `packages/backend/`，前后端共用的类型和常量在 `packages/contracts/`，行业相关的一切在 `industry/`。

## 图谱、脉络和趋势

- `packages/backend/src/intelligence/entities.ts` 用 `industry/taxonomy.ts` 中的主体 ID 维护 `entities` 目录；每次 publication 更新时，在同一个数据库事务里重建文章的 `entity_mentions` 与 `entity_relations` 证据。
- `entity_relations` 只表达“共同出现于同一篇精选动态”，不表达合作或供应等商业关系。图谱、脉络和趋势查询均通过 `selectedCondition` 过滤公开且已过发布时间门槛的内容。
- `/threads/:slug` 按现有 `topics` 将 AIHot `stories` 串成时间线；单篇尚未归组的精选动态暂以文章本身显示，不引入另一套事件聚类。
- `/trends` 从精选文章标签生成 14 个北京时间日计数，对比最近 7 日与此前 7 日。该指标表达报道活跃度，不提供预测或模型生成报告。
- `scripts/seed.ts` 为配置主体建目录，并按 `publications.entity_graph_indexed_at` 续建迁移前的图谱索引。后台分别通过 `/admin/graph-threads` 管理证据图谱与主题脉络、`/admin/trends` 查看可见精选的趋势；内容更正继续通过内容管理、标签覆盖和审计路径完成。

## 几条不变的规则

- **一个公开读取层**：网页、RSS、API、MCP、站点地图、分享图读的都是 `packages/backend/src/publication/`，所以各个出口看到的内容一致。新增公开出口也从这里读。
- **普通页面不调模型**：打开分析师页只读自己的历史；读者主动提交分析问题时，API 才会检索当前公开精选并调用模型。
- **花钱的请求有回执**：每个付费请求（模型、X、公众号、Jina）先记一张回执，拿到结果先存再用。进程重启、任务重试时，复用已经付过钱的结果，不重复花钱（`providers/receipts.ts`）。
- **预算熔断**：每个付费服务有每分钟、每小时、每天的上限，超过就暂停（后台“设置 → 预算”）。
- **安全阀**：`COLLECT_ENABLED`、`MODEL_CALLS_ENABLED`、`FEISHU_CONTENT_PUSH_ENABLED`、`FEISHU_INTERNAL_ENABLED`、`INDEXNOW_SUBMIT_ENABLED` 只决定“发不发出去”，不决定走哪套逻辑。开发和测试时关掉。
- **内容出口匿名**：公开内容对访客和登录读者相同；读者收藏、资料、兴趣、观察清单和分析历史保存在独立的账户表中，绝不复用管理员身份或会话。主题、阅读状态和外观偏好仍保存在浏览器。
- **旧文不刷屏**：发现时已发布超过 48 小时的资料、新信源的存量、回灌的推送，按原文时间归档，不进“今天”、不推送。
- **来源可追溯**：每条精选都链接原文；站内是否显示全文由信源的 `site_fulltext` 决定，默认只显示摘要。

## 读者账户与订阅

- `reader_users` / `reader_sessions` 与 `admin_users` / `admin_sessions` 分表分 cookie。读者账户沿用 EVSir 的 `scrypt:<salt>:<digest>` 密码格式和 `evsir_user_session` 签名 JWT；数据库保存会话令牌哈希、CSRF 令牌与撤销状态。资料接口要求同源校验，会员写请求同时校验会话 CSRF 令牌。
- 注册/登录有 IP 和邮箱限速；读者密码至少 6 个字符，管理员密码至少 12 个字符。改密码会撤销该账户其他会话，并为当前设备签发新会话。
- `reader_interests`、`reader_bookmarks`、`reader_watchlist_items`、`reader_analyst_queries` 属于单独的账户域，查询都以当前 session 的 `reader_id` 限定。
- AI 分析只在用户提交问题时调用 `providers/llm.ts`；结果有引用，模型调用走现有 receipts、预算熔断和 `MODEL_CALLS_ENABLED`。模型未配置或安全阀关闭时显示不可用状态，不生成模拟分析。
- AI 分析师界面分为 `/intelligence` 情报工作台（趋势雷达、已生成趋势报告和分析师入口）与 `/intelligence/analyst` 控制台。控制台沿用 EVSir 的问题输入、近期查询、纯文本分段回答和信号/趋势引用；上下文从已发布精选信号、当前主题趋势与 `status='ready'` 趋势报告中按问题检索，分别最多 8 / 5 / 3 条。打开页面只读历史，不调用模型；提交才经 AIHOT 会员权限、CSRF、每分钟限速、模型回执和预算控制。供应商失败会写入原版确定性回退结果；预算超限与并发回执冲突仍明确报错。
- 后台“内容与情报 → 分析师查询”只读审阅问题、回答和引用；同页入口链接到模型能力配置和订阅方案权限。它不触发 worker、采集或模型任务。
- 邮件订阅写入 `newsletter_subscribers`，退订用哈希管理令牌或登录账户；配置 `BEEHIIV_API_KEY` 和 `BEEHIIV_PUBLICATION_ID` 后才会同步 Beehiiv。Beehiiv 的确认状态会保留为 `pending`，不冒充已激活；本项目没有自动生成/排程邮件内容。
- 读者会员与管理员身份分离。免费/高级方案展示和 AI 分析、观察清单权益保存在 `membership_plan_settings`；手动授予记录在 `reader_manual_memberships`。Paddle 价格、支付配置和 webhook 同步状态分别保存在 `membership_prices`、`membership_payment_config`、`reader_subscriptions` 和 `membership_webhook_events`。Paddle API Key、Client-side Token 与 webhook secret 均使用 `MODEL_CATALOG_ENCRYPTION_KEY` 派生的 AES-256-GCM 加密保存；管理 API 只返回掩码/配置状态。后台“运营管理 → 订阅管理”管理方案/价格/支付配置，“会员管理”查看读者账户和订阅记录。支付只有在管理员配置有效凭据及价格后开放；未经配置时只展示待配置状态，不假定可结账。

## 目录

| 位置 | 内容 |
|---|---|
| `industry/` | 行业包：站名文案、分类标签、主题、示范信源、提示词、门槛、品牌、条款页 |
| `packages/backend/src/sources/` | 六种信源的读取器，抓取调度（`collect.ts`） |
| `packages/backend/src/content/` | 资料入库、判重、正文提取和清洗 |
| `packages/backend/src/editorial/` | 判断与写作：`analyze.ts`（流程）、`prompts.ts`（读提示词）、`models.ts`（每一步用哪个模型） |
| `packages/backend/src/events/` | 事件归组、热度、事件综述 |
| `packages/backend/src/intelligence/` | 实体图谱、主题脉络和精选日序列趋势 |
| `packages/backend/src/accounts/` | 读者密码/会话、个性资料、邮件订阅与分析上下文 |
| `packages/backend/src/publication/` | 公开读取层 |
| `packages/backend/src/reports/` | 日报、周报、月报 |
| `packages/backend/src/providers/` | 模型、向量、X、公众号、Jina 的调用，回执与预算 |
| `packages/backend/src/notify/` | 飞书推送 |
| `packages/backend/src/operations/` | 告警、备份、清理、IndexNow |
| `packages/backend/src/admin/` | 后台接口 |
| `packages/backend/src/leaderboard/`、`monitor/` | 模型榜、Codex 重置监控（见 [模型榜与 Codex 重置监控](leaderboard.md)） |
| `apps/web/app/routes/` | 每个页面一个文件，`routes.ts` 是路由表 |
| `database/migrations/` | 数据库迁移，按编号顺序执行 |
| `scripts/` | 初始化、迁移、种子数据、评测、检查脚本 |
| `tests/` | 后端测试（需要一个名字以 `_test` 或 `_ci` 结尾的空库） |

模型供应商、模型目录和 API Key 由 `model_providers` / `model_catalog` 管理；API Key 用 `MODEL_CATALOG_ENCRYPTION_KEY` 派生的 AES-256-GCM 密钥加密。`providers/llm.ts` 是 OpenAI-compatible 调用与 receipt 适配器，不再内嵌模型目录。能力级选模仍保存在 `settings.models.*`，调用继续经过 receipts 与预算检查。

## 对外出口

| 地址 | 内容 |
|---|---|
| `/` `/all` `/hot` `/daily` `/graph` `/trends` `/intelligence` `/threads` `/topics` | 精选、全部、热点、日报、图谱、趋势、AI 分析、新闻脉络和主题 |
| `/sign-in` `/sign-up` `/settings` `/bookmarks` `/watchlists` | 读者注册登录、资料兴趣、收藏与观察清单 |
| `/feed.xml` `/feed/all.xml` `/feed/full.xml` `/feed/daily.xml` | RSS：精选、全部、全文、日报 |
| `/api/v1/` | 公开 API，文档在 `/openapi-v1.json`，说明页在 `/agent` |
| `/api/site/graph/*` `/api/site/threads*` `/api/site/trends*` | 网站自用的实体图谱、主题脉络与趋势读取接口 |
| `/api/mcp` | MCP 服务，工具名前缀是 `industry/site.ts` 的 `mcpPrefix` |
| `/llms.txt` `/sitemap.xml` `/robots.txt` | 给大模型和搜索引擎的说明 |
| `/admin` | 运营后台；`/admin/graph-threads` 显示图谱证据与主题脉络，`/admin/trends` 显示公开精选趋势 |

## 测试

```bash
npm run typecheck
createdb evsir2_test
DATABASE_URL=postgres://127.0.0.1:5432/evsir2_test node scripts/migrate.ts
DATABASE_URL=postgres://127.0.0.1:5432/evsir2_test npm test
npm run build -w @evsir/web && node --test apps/web/tests/*.test.ts
```

测试不访问任何外部服务：模型和付费接口都由本地假服务回答。
