# EVSir 2.0 跨链路穿越测试报告

**日期：** 2026-10-01  
**范围：** `/Users/yangyong/Projects/AIHOT-main` 本地开发环境；EVSir 源项目只作参考  
**结论：** 前台、读者账户和后台管理的主要接口可以互通，核心账号操作及后台会员干预已实测闭环。当前本地没有采集内容，自动采集、模型分析、付费订阅和邮件投递未形成可验收的真实业务闭环；这是当前环境及服务配置边界，不能据此断言代码链路失效。

## 一、测试范围与安全边界

- 检查公开页面、公开 API、读者注册/资料/登录/收藏/会员、管理端鉴权和页面、后台数据与公开端数据对应关系、采集分析发布的代码链路和现有数据库状态。
- 运行测试、类型检查、生产构建与项目 smoke 脚本。读者侧交互使用唯一测试账户，完成后从本地数据库准确删除。
- 未访问生产环境；未启动 worker 或采集任务；未调用真实模型、邮件、支付、Feishu、IndexNow；未变更现有业务数据库的内容，也未打开安全阀。
- 本地 Web 为 `127.0.0.1:3000`，API 为 `127.0.0.1:3001`，数据库为 `evsir2_local_20260929`，migration 到 `0051_membership_plan_settings.sql`。采集、模型调用、Feishu 推送与 IndexNow 均关闭，未发现正在运行的 worker。

## 二、穿越结果总览

| 业务面 | 结果 | 实际观察 |
| --- | --- | --- |
| 公开前台 | 可用，内容样本不足 | 核心页面和公开 API 正常；当前内容/热点/图谱/脉络/趋势为空，空态明确。 |
| 读者账户 | 关键路径通过 | 浏览器完成注册、资料保存、重新读取、退出；API 验证登录、收藏新增/重复拒绝/删除。测试账户已清理。 |
| 会员权限 | 管理干预闭环通过 | 管理端授予/撤销高级会员后，公开会员状态、观察清单权限和 AI 分析历史权限同步变化。模型请求因安全阀关闭返回 503。 |
| 后台鉴权与页面 | 通过 | 登录态下 19 个主要后台页面和 21 个读取 API 返回 200；未登录后台页面跳转登录，管理 API 返回 401；缺 CSRF 的写入返回 403。 |
| 前后台数据关联 | 通过 | 后台与公开端信源数、日报数、会员方案和内容数一致；详见 E-06。 |
| 采集→分析→发布 | 尚无真实数据闭环 | 26 个已启用信源都未抓取；无 fetch run、article、revision、analysis 或 publication。只能通过代码映射和隔离测试确认机制。 |
| 趋势/图谱/脉络 | 页面与 API 可用，数据闭环未验收 | 42 个实体及 34 个主题标签已存在；没有已发布内容、关系证据或趋势样本。 |
| 日报 | 管理与公开目录可用，内容为空 | 8 篇日报、1 篇周报、1 篇月报均无条目；前台明确显示本期没有入选内容。 |
| 邮件与付费订阅 | 管理面可用，外部闭环未配置 | newsletter 无记录；Beehiiv 未接入。Paddle 无启用配置、价格或订阅记录。 |

## 三、主要发现

### F-01：当前本地环境没有真实采集与精选样本，端到端内容链路暂不能验收

26/26 个信源已启用，但 `fetch_runs=0`、每个信源均无抓取时间，当前无 worker 且 `COLLECT_ENABLED=false`。本地数据库中的 articles、article revisions、analyses、publications、stories、facts、图谱 mentions/relations 都是 0；公开内容统计也为 0。历史 `job_runs` 有 1042 条成功记录，最近一条时间为 2026-09-30 13:30 UTC，但没有正在运行的 worker，所以只能证明历史作业结果。

代码已连接 AIHOT 的自动调度和处理体系：信源采集后进入统一 material/revision，随后执行分阶段预筛、双路四项评分及后续结构/撰写步骤；付费模型调用会关联调用回执，分析写入后按 EVSir 阈值计算发布状态，publication 是网页、API、RSS、MCP、图谱和趋势共同读取的出口。相关实现可从 [信源采集](../../packages/backend/src/sources/collect.ts)、[材料入库](../../packages/backend/src/content/materials.ts)、[分析流程](../../packages/backend/src/editorial/analyze.ts)、[调用回执](../../packages/backend/src/providers/receipts.ts)、[发布事务](../../packages/backend/src/publication/publish.ts) 和 [架构说明](../architecture.md) 追踪。

**判断：** 管线结构存在且自动化没有被后台管理替换；但本地没有真实输入和输出样本，本次无法验收抓取质量、评分分布、阈值表现、发布正确性或图谱索引结果。模型目录有 5 个 provider 记录，但没有 provider key，且模型调用阀关闭。

### F-02：读者注册、资料、收藏与后台会员权限可以形成闭环

浏览器实际完成注册、补充并保存显示名称/城市/行业/职位/关注领域、重新进入个人设置读取资料，以及退出登录。API 侧验证注册、当前用户、资料更新、注销/重新登录、收藏新增、重复收藏冲突和删除。随后后台手动授予高级会员，公开会员接口同步返回高级方案、观察清单上限变为不限、AI 分析历史权限开放；模型分析提交由于 `MODEL_CALLS_ENABLED=false` 返回 503，未发出模型请求。撤销高级会员后，公开方案恢复免费且分析历史返回 403。

测试账户已从本地数据库删除。管理端退出后 session 返回 401；审计日志保留了正常的管理员登录记录。

### F-03：页面/API 到后台数据的关联可核对，当前显示数据一致

同一数据库上的后台与公开读取结果对应：

- 后台信源总数 26，与公开站点统计的 26 一致。
- 后台日报总数 8，与公开日报目录 8 一致；每篇后台 `itemCount=0`。
- 后台实体总数/活动数为 42/42，主题标签为 34。
- 后台会员方案 JSON 与公开 `/api/membership` 方案一致。
- 后台内容总数 0，与公开内容池 0 一致。
- 会员账户 1、Paddle 订阅 0；测试结束后读者账户恢复为原聚合数。

这验证了后台对当前配置/数据的读取路径，以及公开端对同一来源的投影；不等于验证有内容时所有编辑、发布、派生索引操作都能正确完成。

### F-04：订阅与收费的产品配置入口存在，当前没有对外转化闭环

订阅管理能够维护免费/高级方案展示内容、AI 分析权限、观察清单限制及 Paddle 价格/支付配置；定价页已按配置显示免费 `¥0 / 永久`。但本地 Paddle 支付未启用，价格数为 0，订阅记录为 0；checkout 与签名 webhook 没有真实外部交易验证。newsletter 表为 0 行，Beehiiv 配置缺失，邮件简报提交/确认/退订不能在本地完成真实投递闭环。

### F-05：日报管理能够读写与产生 revision，但当前报告内容为空

公开和后台路由均可达，日报可读；当前 8 个日报、1 个周报和 1 个月报均为 0 条内容、0 个事件。页面明确显示空期，没有伪装成已生成有效情报。手动生成日报会调用模型，因此本次未执行。没有已发布文章时，报告列表可用不代表日报业务产出已验收。

### F-06：若认证/导航 API 请求失败，部分界面会把服务故障呈现为游客态或缺少计数

源码审阅发现以下故障语义风险，未做故障注入，不计为已复现线上问题：

- 后台登录页 `/api/auth/options` 请求失败时默认显示密码登录可用，位置：[admin-login.tsx](../../apps/web/app/routes/admin-login.tsx)。
- 后台导航计数 API 失败时回退为空对象，徽标静默消失，位置：[layout.tsx](../../apps/web/app/routes/admin/layout.tsx)。
- 读者 `/api/auth/me` 请求失败会将状态清为空游客；收藏 ID 请求失败会当作空收藏集，位置：[reader-context.tsx](../../apps/web/app/lib/reader-context.tsx)。

这些分支不会生成静态新闻，但会降低用户分辨“真的未登录/无收藏”和“服务暂时不可用”的能力。首页趋势/主题 API 已有明确 unavailable 状态；关于页固定“上百”来源数的业务回退已在本轮移除。

## 四、自动化、分析与发布机制核对

代码路径与当前状态的关系如下：

```text
信源配置 → 调度/采集 → material + revision
                    → 行业预筛 → 双路四项评分 → 结构/摘要分析
                    → 调用回执 → EVSir 发布阈值/人工状态
                    → publication → 前台/API/RSS/MCP
                                      ├→ 图谱证据
                                      ├→ 脉络/主题
                                      ├→ 趋势
                                      └→ 日报/周期报告
```

这一轮运行时只走到了配置和空态读取：信源、标签、实体等基础数据已有；采集尚无记录，后续节点没有当前业务样本。自动调度代码保持原样，本次没有触发或变更 worker。

## 五、验证记录

- 公开页面探测：27 条公开/登录页面返回 200；未登录的后台入口重定向到登录。无效详情及报告路由返回 404，而非 500。
- 公开 API：health、站点统计/时间线/内容池/热点/图谱/脉络/趋势/主题、日报目录、membership、公开 v1 接口均返回预期 200；未授权后台 API 返回 401。
- 浏览器：检查首页、全部、热点、图谱、脉络、趋势、日报、关于、注册、反馈、定价；执行分类筛选、导航跳转、搜索提交及真实读者注册资料流程。空数据页面显示明确空态。
- 后台：认证后 19 个主要 SSR 管理页面和 21 个读取 API 均为 200；未认证管理页面 302 到登录；缺 CSRF 写操作 403；登出后 session 401。
- 自动化测试：后端 129/129 通过（全新 migration-only 隔离 `_test` 数据库）；Web 测试 11/11 通过；`npm run typecheck`、`npm run build -w @evsir/web`、修订后的 `node scripts/smoke.ts --base http://127.0.0.1:3000` 均通过。
- 测试中的模型调用目标由测试内本机 stub 提供，不加载 `.env` 中的真实模型凭据；采集、Feishu、IndexNow 阀仍关闭。另有一次首跑因模型安全阀阻断本地 stub，不计入最终结果。
- 一条 React Router 开发态 HMR 日志提示 `daily-latest` route module update 未匹配；随后日报页面导航和重载均成功，没有复现页面故障。Fastify 测试有 `disableRequestLogging` 弃用警告，但测试通过。
- 本次新建的隔离 `_test` 数据库未删除，以免越过本地资源保留边界；名字记录在工作区 `findings.md`。

## 六、修复与验证边界

本次穿越测试顺手修复并回归：关于页 API 失败时显示静态“上百”来源数；日报通用 AI 行业标签；过期 smoke `/starred` 路径。分析测试 setup 也补入标准实体 seed，使全新 migration-only 测试库可以通过。没有变更采集调度、模型安全阀、付费/邮件配置或生产环境。

仍需在启用本地测试服务配置后补做数据驱动验收：至少让一个受控信源完成抓取、材料 revision、四项评分/回执、发布与图谱/趋势更新；并为 newsletter/Beehiiv、Paddle checkout/webhook 配置隔离的沙箱服务后验证。当前不应将“路由 200、代码存在、空态正常”解读为上述业务已实测闭环。

## 七、证据与路径索引

| 证据 | 类型 | 可复查路径 |
| --- | --- | --- |
| E-01 | Web/API/DB 当前本地运行状态、安全阀、migration、数据聚合 | 本报告第二、三节；工作区 `findings.md` |
| E-02 | 公开页面和 API 状态、浏览器操作结果 | 本报告第五节；路由 `apps/web/app/routes/`、公开 API `apps/api/src/routes/` |
| E-03 | 读者注册、资料、收藏与会员授予/撤销实际操作 | 本报告第三节 F-02；读者 API `apps/api/src/routes/reader-auth.ts`、`member.ts`、`membership.ts` |
| E-04 | 管理鉴权、CSRF、页面及读取 API | 本报告第三节 F-03、第五节；后台接口 `apps/api/src/routes/admin.ts`、`apps/web/app/routes/admin/` |
| E-05 | 信源→material/revision→analysis/receipt→publication 代码链 | `packages/backend/src/sources/collect.ts`、`content/materials.ts`、`editorial/analyze.ts`、`providers/receipts.ts`、`publication/publish.ts` |
| E-06 | 前后台计数与会员方案对应 | 本报告第三节 F-03；后台查询 `packages/backend/src/admin/`，公开读层 `packages/backend/src/publication/` |
| E-07 | 日报、会员、newsletter/Paddle 配置和本地缺口 | 本报告第二、三节 F-04/F-05；`packages/backend/src/admin/daily.ts`、`admin/membership-plans.ts`、`providers/beehiiv.ts`、`apps/api/src/routes/membership.ts` |
| E-08 | 静态 fallback 风险及修复 | F-06；`apps/web/app/routes/about.tsx`、`admin-login.tsx`、`admin/layout.tsx`、`app/lib/reader-context.tsx` |
| E-09 | 自动化回归结果 | 本报告第五节；`tests/`、`apps/web/tests/`、`scripts/smoke.ts` |
