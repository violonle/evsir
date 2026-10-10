# EVSir 2.0 技术栈

更新时间：2026-09-29

## 现有主体

- Node.js 24.11 或更高版本，TypeScript 原生运行。
- npm workspaces：`apps/web`、`apps/api`、`apps/worker`、`packages/backend`、`packages/contracts`、`industry`。
- Web：React Router SSR、React、Tailwind CSS。
- API：Fastify。
- 数据：PostgreSQL，`postgres.js` 原生 SQL，增量迁移位于 `database/migrations/`。
- 后台任务：pg-boss，worker 持有采集、分析、归组、报告和运营定时任务。
- 部署：Docker Compose，包含 setup、api、worker、web 和 PostgreSQL。

## 融合约束

- 图谱、脉络和趋势代码进入 `packages/backend/src/intelligence`、`packages/contracts/src/intelligence.ts`、`apps/api` 与 `apps/web` 的既有分层；图谱/脉络管理位于 `packages/backend/src/admin/graph-threads.ts` 与 `/admin/graph-threads`，趋势管理位于 `packages/backend/src/admin/trends.ts` 与 `/admin/trends`。
- 所有公开出口遵守 `packages/backend/src/publication/` 的发布规则。
- 图谱关系按文章保存共同报道证据；脉络复用已有主题/故事；趋势以精选日计数计算，不新增并行事件、主题和热点排名表。
- 趋势数值是报道活跃度，不是销量、市场走势、概率预测或模型前瞻。
- 环境变量名和用途以 `.env.example` 为准；不得复制或提交任何密钥。
- 大模型供应商与模型目录使用数据库管理；供应商 API Key 加密存储，能力级模型切换继续单独审计。
- 开发、测试时关闭外部采集、模型调用、通知和索引提交安全阀。
