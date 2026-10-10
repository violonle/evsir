# EVSir 2.0 穿越问题分阶段修复记录

**日期：** 2026-10-02  
**范围：** `/Users/yangyong/Projects/EVSir 2.0` 本地项目、业务库与本地 Worker；未访问生产。  
**结论：** 回执恢复、60分发布门槛、smoke 收费墙预期、分析测试夹具、失败分组和四条汽车信源问题已修复并验证。懂车帝仍因上游 RSSHub 路由不存在、原站抓取返回空内容而不可用；没有替用户选一个不同媒体替代它。

## 分阶段结果

### 1. 未知回执的自动恢复

- 回执恢复按当前五个分析阶段名称和 `article:<id>@<revision>` subject 关联文章；释放回执、更新 attempt、重置失败文章并写入 pg-boss 队列在同一事务提交。
- 增加对历史遗留状态的单次恢复：旧代码已将回执标记为自动释放，但因阶段名判断错误没有排队的文章会被识别并恢复；恢复记录写入 audit log。处理有200条上限，每次 `ops.recover` 分批运行。
- 本地旧滞留文章共403篇，经两次 Worker 定时恢复入队。剩余1篇的回执在第一次重试后再次 outcome unknown，自动恢复遵守“一次自动重试”的限制，留在后台“运行”供管理员核对供应商计费后处理。
- 针对 staged purpose、历史孤儿记录及重复恢复新增回归用例。

### 2. 自动发布阈值与人工覆盖

- `published` 才自动进入公共池；`pending_review` 只有显式人工精选或人工发布覆盖时才可见；`draft` 不可通过精选标记绕过。
- 新增 `0061_pending_review_visibility.sql`，本地业务库已应用。复核时121条低于60分、未人工覆盖的待审核文章全部不eligible；21条显式手工精选仍 eligible。新采集的低分待审核文章也遵循同一规则。
- 自动精选线仍为73；本次没有改分数或精选状态。

### 3. QA 回归脚本与测试夹具

- Smoke 对四个匿名会员 API 将402视为预期收费墙响应，不再要求200。
- 分析测试以导入的实际 `PREFILTER_SYSTEM` 分类 stub，不依赖提示词的具体措辞；intelligence API 测试改为验证游客402、内部数据层和数据结构。
- 失败分组现在先掩码 `article:<id>@<revision>` 再截断错误文本，避免39篇相同 JSON 解析失败被拆成39个互不相同的组。
- `npm run typecheck` 通过；全新 `_test` 数据库应用59条迁移后，完整自动化套件 **135/135 通过**。本地 `node scripts/smoke.ts --base http://127.0.0.1:3000` 全部通过。

### 4. 历史失败材料

- 使用后台同一失败组重排队流程、`codex-repair` 审计原因，精准重排队39篇此前因 `No JSON object in model output` 达到重试上限的材料；没有重排队其它失败类型。
- Worker 使用修复后的响应解析器处理后，当前失败池中该 JSON 解析错误为0。
- SiliconFlow 当日预算限额为20,000次请求。未收到可用于计算实际人民币费用的本地成本字段；不要把调用次数等同实际费用。

### 5. RSSHub 与汽车信源

- 启动 Docker Desktop 后，既有 `evsir2-rsshub-local` 容器按 `unless-stopped` 恢复，RSSHub 本机端口1200的根页返回200。官方 [RSSHub 路由目录](https://docs.rsshub.app/routes.json) 中无法找到旧的懂车帝、汽车之家、盖世汽车和第一电动网路由；本机 RSSHub 对这些旧路径也返回404。
- 保留原有汽车之家和第一电动网发布者，改为项目已有 `web_list` 采集方式。汽车之家预览67条、第一电动网20条；补充汽车之家相对发布时间解析，时间、标题、链接均从原站页面提取。Worker 首轮各新增8条，使用最终解析代码复查又分别新增52条和12条。
- 盖世汽车改用[盖世汽车官方RSS页面](https://autonews.gasgoo.com/rss)提供的 XML feed，Worker HTTP/XML解析成功，发现20条并新增8条。
- RSSHub 的电动邦路由有效，但之前主机 Worker 的 SSRF 防护拒绝访问 `localhost:1200`。现在只对与 `RSSHUB_URL` 精确同源、且主机是 localhost/loopback 或 Compose 服务名 `rsshub` 的 RSSHub 请求开放；其他私网目标仍被拒绝。自动重试发现25条、没有重复入库，来源状态转为 `ok`。
- **懂车帝仍待处理。** 官方 RSSHub 路由目录没有该 namespace，本机站点列表返回空正文；保持原有记录和 `failing` 状态，不擅自换成其它媒体。需用户决定保留等待、指定替代源，或授权按汽车行业补充源。

## 本地数据与服务状态

- 业务库已应用 `0061_pending_review_visibility.sql` 和 `0062_restore_automotive_source_routes.sql`；没有触碰生产。
- 修复后的 Worker 仍以单个本地实例运行，当前没有正在运行的测试进程；采集与模型沿既有安全阀运行。
- Docker Desktop 启动时，除 RSSHub 外，本机已有的 ComAlert PostgreSQL、Collectly Supabase、HRONE Keycloak、ShopPro RabbitMQ/Redis/MySQL 等容器也因原有 restart policy 进入运行状态。没有停止、删除或修改这些容器。
- 本次没有执行支付、邮件、真实分享或后台登录写操作。Paddle/邮件未闭环的审计边界保持不变。

## 修改文件

- 回执自动恢复与来源采集 SSRF 专项允许：`packages/backend/src/admin/runs.ts`、`packages/backend/src/lib/http-fetch.ts`、`packages/backend/src/sources/rss.ts`
- 公共池阈值：`packages/backend/src/publication/rules.ts`、`packages/backend/src/publication/publish.ts`
- 相对发布时间解析、来源种子：`packages/backend/src/sources/web-list.ts`、`industry/sources.json`
- 测试/运维门槛：`scripts/smoke.ts`、`tests/`
- 本地数据迁移：`database/migrations/0061_pending_review_visibility.sql`、`database/migrations/0062_restore_automotive_source_routes.sql`

## 未完成边界

1. 懂车帝缺少可用上游 route/可读取原站列表，替换来源涉及“监控哪些信源”的产品选择，等待用户决定。
2. 一条二次 outcome unknown 回执需管理员查供应商控制台确认是否计费，再在 `/admin/runs` 处理；系统不会自动发起第三次收费请求。
3. Beehiiv、真实 Paddle checkout/webhook 和会员态登录后的全量后台操作不属于本轮已验证范围。
