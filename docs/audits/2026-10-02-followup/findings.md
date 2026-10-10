# 穿越复核发现

> 仅记录本次实测；时间均为 2026-10-02 本地环境。敏感值一律不记。

## 环境

- Web/API 分别监听 `127.0.0.1:3000`、`:3001`；PostgreSQL 监听本机 5432，RSSHub 1200 无监听。数据库为本地 `evsir2_local_20260929`。
- `.env` 当前 `COLLECT_ENABLED=on`、`MODEL_CALLS_ENABLED=on`；Feishu/IndexNow 开关未设置。Worker 进程仍运行；本次未启动、停止或手动触发任务。Web/API 均为本地进程。
- `.env` 中未发现 Beehiiv 或 Paddle 明文变量；这不排除 Paddle 凭据存在后台加密目录/数据库，需核实实际会员/集成配置后再判断。

## 页面与 API

- `node scripts/smoke.ts --base http://127.0.0.1:3000`：列出的 27 个页面和非付费机器出口均 200；`/api/site/graph/entities`、`/threads`、`/trends`、`/topics` 返回 402。
- 这 4 个 API 是高级会员功能的未登录收费墙响应，与 10 月 1 日报告一致，页面路由本身仍 200；当前 smoke 仍将它们写成必须 200，因此整体退出码 1 是 smoke 期望过期/不匹配，不是这 4 个页面的 500。还需在浏览器确认收费墙语义。
- 桌面浏览器首页实际渲染当天精选头条、精选列表、趋势雷达、实体索引、热门话题、观察清单与邮件订阅入口；账号水合完成后，观察清单显示登录提示，不再停留在“正在加载”。头条评分与 headline/current manual selection 并存，不能据此判定自动精选阈值不生效。
- 公开页面穿越：`/all?page=2`、`/hot`、`/daily`、`/items/:id` 有内容并正常呈现；`/graph`、`/threads`、`/trends`、`/topics`、`/intelligence`、`/intelligence/analyst` 在匿名态均显示高级会员收费墙；`/watchlists` 与邮件管理要求登录；登录/注册页表单可见，未提交。
- 定价 API 提供月付 ¥19.90、年付 ¥199；支付功能当前 `enabled=false`、environment 为 production、API key 与 client token 已保存、webhook secret 未保存，且当前高级会员订单为 0。故订阅界面可展示方案，但结账/签名 webhook 尚未闭环；本次未点结账。
- 前台发现实际内容管线已有 899 篇 article、1659 revisions、478 analyses、457 publications、43 selected；本地 `selectedToday=13`。首页与日报显示真实精选内容，图谱/趋势/实体索引也有实际数据投影（匿名时仍受 402 会员墙）。
- API 投影对账：`/api/site/pool` 返回 `40/page, total=181, pageCount=5`，与 DB eligible=181 一致；`/api/v1/selected/snapshot` 返回 43，与 DB selected=43 一致；首页 insights 返回 headline、5 trends、7 entities、5 hot topics；精选 timeline 返回 20 张聚合卡且带 next cursor；`/api/site/hot` 返回 3 条 48h 热点；`/api/site/reports/daily/latest-page` 返回 200。
- 图谱索引有真实派生数据：42 entities、155 mentions、38 relation-evidence rows，其中 24 条当前关联已发布精选；selected entity graph index backlog=0。日报索引有 10/2、10/1 两日记录、周/月报记录也存在；10/2日报 API 有 sections/highlights 内容。
- 浏览器只读验证分类筛选、站内搜索 `比亚迪`、全部页第 2 页均正常返回对应标题与结果；详情页显示四项评分、AI 导读、为何重要、评论登录门槛、概览/相关信号。匿名收藏及后台 APIs 为 401，会员图谱类 API 为 402，和前端权限页一致。
- 会员页面水合后正确显示免费 ¥0、月付 ¥19.90、年付 ¥199 三卡；因 Paddle `enabled=false`，CTA 为登录后订阅/未开放，未尝试外部 checkout。

## 账户、会员与后台

- 匿名 `GET /api/auth/me` 返回 200 且 `user=null`；会员观察清单/AI 分析接口返回 401，管理员 runs 接口返回 401。`/sign-in`、`/sign-up` 和 `/admin/login` 页面均可打开，未提交登录、注册或管理表单。
- 邮件简报表当前没有订阅者，Beehiiv 后台加密凭据也未配置；订阅端到端发送/确认/退订无法验证。Paddle 支付 `enabled=false`，没有 webhook secret，也没有订阅记录；定价展示可用但支付闭环当前关闭。
- 后台本轮只检查了匿名入口、未授权 API 状态和后台数据链映射，没有登录管理员操作或逐页验证写操作；因此不能据此确认登录后的每个编辑/审核操作。

## 采集、分析、发布与派生功能

- 过去 24 小时 26 个启用信源累计 686 次抓取成功、33 次失败；21 个 health=ok、1 degraded、4 failing。懂车帝、汽车之家、盖世汽车、第一电动网各 7 次失败、期间无成功抓取；电动邦 26 次成功/5 次失败，当前 degraded。
- Worker 最近心跳为 2026-10-02 19:29（北京时间），`sources.schedule` 最近运行成功；过去 24h 的 scheduler/content sweep/translation/hot rank 等 `job_runs` 均显示 ok。PGBoss 另有 `events.group` 4 项、`events.digest` 2 项 failed；错误分类为回执结果未知或模型输出不可解析。
- 当前 article 状态：261 analyzed、194 blocked、444 failed。404 篇 `processing_error` 精确匹配 `receipt <id> outcome unknown`；已关联的分阶段回执中 387 个 purpose 为 `understand_article`、15 个为 `summarize_article`、1 个为 `structure_article`，另有 1 条仍处于 unknown。源码 `autoReleaseUnknownReceipts` 只在 `purpose === 'analyze_article'` 时解析 subject 并重入队；代码中实际分析调用使用 `prefilter_article`、`score_article`、`structure_article`、`understand_article` 等阶段名。因此回执自动释放虽执行，但无法定位文章重入队。数据库中这些文章仍是 failed，这是高优先级自动恢复缺陷；本次未调用人工批量重入队。
- 另有 39 篇因 `No JSON object in model output` 达到 3 次尝试上限而进入 failed，最近一次为 2026-10-02 11:56（北京时间）；和前次压缩响应解析修复时间相符，但这些历史失败不会自动重处理。444 篇失败约占现有 899 篇 articles 的 49%；公开精选仍持续产出，历史失败池尚未闭环。
- 精选规则复核：设置为 `autoPublishScore=60`、`autoFeatureScore=73`。当前公共池内 120 篇分数低于 60 的记录仍为 `public + eligible`：99 篇 `pending_review` 且未精选，另 21 篇 `pending_review` 被显式人工精选覆盖。原因是 `isPoolEligible()` 只排除 `draft`，而 `publishArticle` 对未隔离信源默认 visibility=`public`；所以“自动发布阈值 60”当前并非 /all 的硬可见性门槛。21 篇低分精选均有显式手动 `selected=true` 覆盖，符合人工精选操作；99 篇待审核仍能出现在全部页，是设置名称/业务期望与发布规则间的潜在不一致。
- 数码/手机领域体量核对：公共 eligible 池中 `digital_it` 27 篇（精选 5），关键词匹配手机/iphone/Mate/折叠屏的19篇中精选5篇；这5篇均为显式手动精选覆盖，不能据此证明自动模型权重已经降低或校准，仍需用标注样本评估。此次未更改任何精选状态。

## 缺陷与未验证边界

- 当前 smoke `/api/site/graph/entities`、`/threads`、`/trends`、`/topics` 4 项因匿名请求返回 402 而失败退出；产品收费墙行为正确，问题是 smoke 把高级会员接口误设为必须 200，导致后续 CI/发布健康检查产生假失败。
- Beehiiv 环境凭据缺失且 newsletter_subscribers 表无记录；无法验证订阅确认/退订/邮件投递。Paddle 启用关闭、webhook secret 缺失、无订阅，不能验证 checkout/webhook。无会员会话，不能实测付费内容放行路径。
- 隔离自动化回归没有完成：在独立 `_test` 数据库中应用全部迁移并启动测试后，分析测试的提示词断言仍匹配旧版本精确文案，导致本地 stub 不能正确识别当前预筛阶段；另有 shutdown/analysis 测试失败或超时。旧断言与当前提示词不一致已由直接对照确认，但整套测试结果仍为不确定，不能报告为通过或归因全部超时为产品故障。测试进程已终止，隔离测试数据库已删除；业务库与 Worker 未连接该测试库。
- 由于不登录管理后台，本轮只核对后台未授权路由/API和后台数据链映射，未逐屏操作登录后的管理页面；管理员写操作未测试。无独立测试读者账户，不测试收藏、观察项、评论、资料修改等持久化用户写操作。
- 不手动触发 worker/采集/模型；运行状态只按现有 heartbeat、job_runs、fetch_runs、receipts 和 PGBoss 队列证据判断。未触达生产。
