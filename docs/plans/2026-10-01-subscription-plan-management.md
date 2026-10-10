# EVSir 2.0 订阅方案管理

## 现状

- Paddle checkout、签名 webhook、订阅状态同步和订阅记录已经存在。
- 后台“会员管理”已有账户/订阅记录/套餐与支付视图；套餐与支付只管理 Paddle 凭据和高级会员 Paddle Price ID、金额、周期、币种。
- 公开 `/pricing` 只显示固定权益文案；免费金额固定为 0，高级会员金额没有在卡片中显示。会员权限与免费观察清单上限写在后端代码中。
- 当前本地库支付未启用，且没有 `membership_prices` 记录；不能填入未经确认的高级会员金额。

## 实施方案

- 在“运营管理”增加独立“订阅管理”路由；会员管理继续负责账户与 Paddle 订阅记录。
- 新增 `membership_plan_settings`，仅承载免费/高级两种既有方案的展示名、说明、可编辑权益文案、观察清单上限和 AI 分析权限；初始化值复现现有功能。
- 把已有 Paddle 配置和金额管理从会员账户页移到订阅管理页，继续使用 `membership_payment_config` 与 `membership_prices`，金额与实际结账所选 Paddle Price ID 保持一对一。
- 公共定价接口读取数据库方案展示和权限；高级会员显示启用价格，即使支付暂未开放也显示金额。没有配置可展示价格时明确显示待配置，不造价。
- AI 分析 API、历史记录 API、观察清单 API 在服务端依据数据库权限执行；客户端只按同一配置展示入口。
- 所有后台方案修改要求操作原因并写入审计；管理 API 继续使用现有管理员会话与 CSRF。

## 已实施范围

- 新增 `membership_plan_settings` 与后台方案编辑接口；支持免费/高级方案名称、说明、权益文案、观察清单上限和 AI 分析权限。
- 新增 `/admin/subscriptions` 并列入“运营管理”；会员管理保留账户和订阅记录，价格与支付配置集中在订阅管理。
- `/pricing` 读取数据库方案内容；免费固定显示 `¥0 / 永久`，高级会员列出启用 Paddle 价格，否则标明价格待配置。
- `readerPrincipal` 返回方案能力；观察清单限额、AI 分析提交与历史接口按数据库配置执行。

## 本地验证（2026-10-01）

- `npm run typecheck` 通过；`npm run build -w @evsir/web` 通过。
- migration `0051_membership_plan_settings.sql` 已应用到 `evsir2_local_20260929`（PostgreSQL `127.0.0.1`）。
- `/api/health`、`/api/membership`、`/pricing` 返回 200；浏览器 accessibility snapshot 核实定价页显示免费 `¥0 / 永久`、高级会员“订阅金额待配置”；未登录 `/api/admin/membership/plans` 返回 401，未登录 `/admin/subscriptions` 重定向登录。
- 本地支付未启用且无 Paddle 价格记录；公开方案读到免费方案上限 20、AI 分析关闭，高级方案观察清单不限量、AI 分析启用。没有配置虚构价格。
- 未运行测试套件、模型、worker、采集或真实 Paddle checkout/webhook；未触达生产。管理员登录后的视觉交互未核验。

## 验证边界

- 做类型检查、生产构建和本地 API/SSR 核验；不触发真实 Paddle 付款、webhook、模型调用或生产环境。
- 本地价格为空时，只能验证待配置状态；真实购买金额须由管理员在后台录入与 Paddle 控制台一致的价格映射。

## Paddle Live 目录与本机配置跟进（2026-10-01）

- Paddle Live 已创建 SaaS 产品 `EVSir`（`pro_01m3tpzs7b5yhqfk13fdnrzzgy`），含两个 Active CNY recurring price：`¥19.90/Monthly`（`pri_01m3tq60mfpx3cg9pg7wgtsqkr`）与 `¥199.00/Yearly`（`pri_01m3tq7a7qvfrecrqfk9yy2h8j`）。误创建的一个同名空产品已归档，现仅保留一个 Active EVSir 产品。
- Paddle Live API Key `EVSir 2.0 Local Checkout` 已建为可轮换密钥，90 天到期，权限为 Transactions Write（Paddle 自动包含同资源 Read）；Client-side Token `EVSir 2.0 Checkout` 已创建。两项已写入本机订阅管理，API Key 和 Client-side Token 均使用 AES-256-GCM 加密；后台只返回掩码。没有把密钥写入文档或环境文件。
- 本地 `membership_prices` 已映射两项 Paddle Price ID，前台 `/pricing` 显示 ¥19.90/月和 ¥199/年；公开会员 API 为 `environment=production`、`enabled=false`、不返回 Client-side Token。后台购买开关保持关闭，没有发起真实交易。
- 新迁移 `0052_encrypt_paddle_client_token.sql` 移除 Client-side Token 明文列并改用密文/IV/tag/hint；本地迁移、typecheck、Web build 通过。运行时确认三项中已配置的 API Key 和 Client-side Token 可正确解密，数据库只保存密文；当前 webhook secret 尚未创建。
- **待完成：** 用户提供 `https://evsir.vip` 作为公网地址；只读检查首页和 `/api/health` 为 200，但 `GET /api/membership` 与 `POST /api/webhooks/paddle` 均为 404，当前生产域名未部署/路由 EVSir 2.0 的会员 API。尚未创建 Paddle 通知目标或 webhook secret，避免 Live 账单事件发往失效路由。收到实际部署该 API 的 HTTPS 地址，或获得部署新后端到此域名的明确授权后再继续；购买开关保持关闭。
