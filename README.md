# EVSir 2.0

EVSir 2.0 是面向汽车、新能源和相关科技的行业情报站。它从信源采集资料，执行预筛和双重评分，把多篇报道聚合成事件，并通过精选、热点、日报、周报、月报、RSS、公开 API 与 MCP 提供内容。

## 当前融合范围

- 保留现有采集、内容分析、来源分级、精选校准、事件归组、付费调用回执、预算控制和运营后台。
- 行业配置采用 EVSir 的汽车与科技分类、精选信源和主题。
- EVSir 的公开端视觉、实体图谱、新闻脉络和趋势已接入：关系来自精选文章证据；脉络复用现有故事；趋势按近 14 个北京时间日的精选动态量计算。
- 读者注册登录、个人资料/兴趣、跨设备收藏、观察清单、带引用的 AI 分析和邮件订阅管理已接入，读者会话与管理员身份分离。AI 分析按 EVSir 结构分为 `/intelligence` 情报工作台与 `/intelligence/analyst` 分析师控制台。
- 邮件订阅在配置 Beehiiv 凭据后同步；未配置时会明确停留在待处理状态。Paddle、付费等级和会员权益尚未迁入。
- 趋势变化描述报道活跃度，不代表汽车销量、市场走势或未来预测。EVSir 的 premium AI 趋势报告尚未移植。
- 当前融合阶段进度和边界见 [分阶段计划](docs/plans/2026-09-29-evsir-2-fusion.md)。
- AI 专属模型榜和重置监控当前关闭。

## 技术结构

| 目录 | 职责 |
|---|---|
| `apps/web` | React Router 服务端渲染网页 |
| `apps/api` | Fastify、后台和公开接口、RSS、MCP |
| `apps/worker` | 信源采集、AI 处理、事件归组、日报与运营任务 |
| `packages/backend` | 领域服务、数据库访问、模型和信源集成 |
| `packages/contracts` | Web/API 共用类型 |
| `industry` | EVSir 站点身份、分类、主题、信源和提示词 |
| `database/migrations` | PostgreSQL 增量迁移 |
| `wechat-pipeline` | 公众号内容生产工作台，独立运行 |

技术栈：Node.js 24.11+、TypeScript、React Router、Fastify、PostgreSQL、pg-boss 和 Docker Compose。

## 本地运行

需要 Node.js 24.11+ 和 Docker Compose。先创建本地环境文件并生成管理员和模型密钥加密配置：

```bash
node scripts/init-env.ts
docker compose up -d --build
```

启动后登录后台，在“系统 → 模型与评测 → 供应商与模型”中添加模型服务。

示例配置默认关闭采集和模型调用。需要正式采集时，先配置模型、信源和预算，再在 `.env` 中设置 `COLLECT_ENABLED=true` 和 `MODEL_CALLS_ENABLED=true` 并重启相应服务；模型调用可能产生费用。

未设置这两个变量时，自动采集调度（包括信源图标刷新）及模型调用也保持关闭。升级时若依赖旧的缺省启用行为，需要显式设置对应变量并重启服务。

网站默认运行在 `http://localhost:3000`，管理后台为 `/admin`；图谱/脉络管理位于 `/admin/graph-threads`，趋势管理位于 `/admin/trends`。信源、主题和评分规则见 `industry/`；部署方式与环境变量说明见 [部署文档](docs/deploy.md)。

公众号内容工作台的配置与运行方法见 [wechat-pipeline/README.md](wechat-pipeline/README.md)。它单独读取站点 API；其本地配置和生成内容不纳入仓库。

开发和手动测试时保持 `COLLECT_ENABLED`、`MODEL_CALLS_ENABLED`、`FEISHU_*_ENABLED` 与 `INDEXNOW_SUBMIT_ENABLED` 关闭。测试使用隔离的 `_test` 或 `_ci` 数据库，不访问生产数据或付费服务。模型功能的不变量测试对本地 stub 显式启用模型调用，使用测试凭据。

## 评测与校准

精选由预筛、两次独立评分和信源等级门槛组成。当前评分门槛尚未用 EVSir 汽车领域样本校准；上线前应按 [精选与校准](docs/selection.md) 制作标注集并通过 SelectBench 复核。

## 许可

代码许可见 [LICENSE](LICENSE)，第三方素材和品牌说明见 [NOTICE](NOTICE)。EVSir 2.0 使用 EVSir 品牌资产。

本项目基于 [AIHOT](https://github.com/KKKKhazix/AIHOT) 的开源代码开发，保留上游版权和许可证声明。EVSir 品牌及第三方商标、内容的使用范围见 NOTICE 和相应权利人的许可。
