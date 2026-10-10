# EVSir 2.0 穿越测试发现

日期：2026-10-01。完整结论见 [`docs/reports/2026-10-01-evsir2-cross-traversal-report.md`](docs/reports/2026-10-01-evsir2-cross-traversal-report.md)。

## 环境与安全阀

- 本地 Web `127.0.0.1:3000`、API `127.0.0.1:3001`，数据库 `evsir2_local_20260929`，迁移至 `0051_membership_plan_settings.sql`。
- `COLLECT_ENABLED=false`、`MODEL_CALLS_ENABLED=false`、Feishu 内容推送与 IndexNow 均关闭；未发现 worker 进程。没有启动采集、worker、模型、支付、邮件、Feishu、IndexNow 或生产环境操作。
- 未读取或记录密码、邮箱、session cookie、CSRF token 等凭据/个人数据。

## 穿越结果

- 27 个公开/登录页面探测返回 200；无效详情/报告返回 404。核心公开 APIs 均 200，未授权管理 API 为 401。
- 浏览器检查首页、全部、热点、图谱、脉络、趋势、日报、关于、注册、反馈、定价；分类筛选、搜索和导航跳转成功，内容为空时显示空态。
- 读者实际完成注册、资料保存和回读、退出；API 侧完成登录、观察清单新增/重复拒绝/删除。后台授予/撤销高级会员后，公开计划、清单额度和 AI 分析历史权限同步变化。分析请求因模型安全阀关闭返回 503。临时读者已删除。
- 登录后台后 19 个主要 SSR 页面、21 个读取 API 为 200；未登录页面 302 到登录，后台 APIs 401，无 CSRF 的后台写入 403，后台登出后的 session 401。
- 后台信源 26 = 公开统计 26；后台日报 8 = 公开日报 8（均为 0 条目）；后台实体 42/42、主题标签 34；后台与公开会员方案 JSON 一致；后台内容 0 = 公开内容池 0。
- 后端测试 129/129，Web 测试 11/11，root typecheck、Web build、修订后 smoke 全通过。模型路径使用本地 stub，采集/消息/索引安全阀保持关闭。

## 关键业务缺口

1. **真实内容链路没有样本。** 26 个已启用信源全未抓取，`fetch_runs=0`、无 worker；articles、revisions、analyses、publications、stories、facts 与图谱证据均为 0。历史 1042 条 job_runs 是旧作业记录，不能证明当前调度在运行。因此采集质量、评分阈值、发布结果和图谱/趋势产出尚未运行时验收。
2. **模型分析未在线验证。** 目录有 5 个 provider 记录，但没有 provider key，模型开关关闭。本地 API 正确返回不可用；隔离测试使用本地 stub，不代表真实模型质量。
3. **订阅转化未闭环。** Paddle 未启用、价格 0、真实订阅 0；newsletter 0 行，Beehiiv 未配置。后台管理入口存在，但真实 checkout/webhook/邮件未验证。
4. **报告数据为空。** 本地 8 日报、1 周报、1 月报均无事件/条目；生成操作会调用模型，未执行。
5. **错误态有混淆风险（源代码审阅，未故障注入）。** `/api/auth/options` 失败被当作密码登录可用；admin nav counts 失败静默隐藏徽标；读者 `/api/auth/me` 失败呈现游客态，bookmark API 失败呈现空收藏集。路径：`apps/web/app/routes/admin-login.tsx`、`admin/layout.tsx`、`app/lib/reader-context.tsx`。

## 穿越链机制与当前状态

静态代码路径：信源采集 → material/revision → 分阶段预筛 → 双路 EVSir 四项评分 → 结构/摘要 → 调用回执 → 发布阈值/人工状态 → publication → 前台/API/RSS/MCP，并由 publication 驱动图谱、脉络、趋势和报告。路径：`packages/backend/src/sources/collect.ts`、`content/materials.ts`、`editorial/analyze.ts`、`providers/receipts.ts`、`publication/publish.ts`。后台操作仍只是管理/人工介入，不取代 AIHOT 自动调度。本地采集未发生，publication 后的链路无实际样本。

## 本次审计修复及相关测试

- 关于页统计 API 失败时固定显示“上百”来源数，改成明确 unavailable 状态。
- 日报的泛 AI 行业刊名/标题改为汽车情报文案。
- `scripts/smoke.ts` 删除已过期 `/starred`，改测 `/bookmarks` 并覆盖图谱/脉络/趋势/日报/会员 APIs。
- 分析测试 setup 为 migration-only DB 加标准实体 seed。
- 本次新建的隔离测试库留存（未删除）：`evsir2_cross_20261001_test`、`evsir2_cross_20261001_full_test`、`evsir2_cross_20261001_ci_test`、`evsir2_cross_20261001_clean_test`。首个测试库在安全阀阻断本地 stub 时记录为无效首跑，其余完整结果见报告。

## 开发态观察

- 有一条 `daily-latest` React Router HMR module 更新提示；其后日报路由重载成功，未复现页面故障。
- 测试日志中 Fastify `disableRequestLogging` deprecation warning 不影响测试通过。
- 临时 CUA 测试标签已关闭；原有用户浏览器标签未动，未修改其页面状态。

