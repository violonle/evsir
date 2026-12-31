# 部署

## 用 Docker（推荐）

需要一台装了 Docker（带 Compose）的机器。云服务器建议至少 2 核、4 GB 内存，构建镜像时要用到。

```bash
# 在 EVSir 2.0 项目根目录运行
node scripts/init-env.ts
docker compose up -d --build
```

`init-env.ts` 会生成 `.env`，填好随机密钥和管理员密码，并把管理员密码打印一次。新生成的 `MODEL_CATALOG_ENCRYPTION_KEY` 用于加密数据库中的供应商 API Key。机器上没有 Node 的话，把 `.env.example` 复制成 `.env`，自己填 `ADMIN_PASSWORD`（至少 12 位）、`SESSION_SECRET`、`USER_SESSION_SECRET`、`IMG_PROXY_SIGN_SECRET`、`MODEL_CATALOG_ENCRYPTION_KEY` 和 `POSTGRES_PASSWORD`（随机值可用 `openssl rand -hex 32` 生成）。启动并登录后台后，在“系统 → 模型与评测 → 供应商与模型”中添加供应商和模型，再为每项分析能力选择模型。

启动后打开 `http://服务器地址:3000`，后台在 `/admin`，用管理员密码登录。示例配置默认关闭采集和模型调用，因此启动后不会自动产生新内容或模型费用。确认信源、模型和预算后，在 `.env` 中设置 `COLLECT_ENABLED=true`、`MODEL_CALLS_ENABLED=true`，然后重启服务。采集及模型处理所需时间和费用取决于信源、内容量及供应商。

未设置这两个变量时，自动采集调度（包括信源图标刷新）及模型调用也保持关闭。升级时若依赖旧的缺省启用行为，需要显式设置对应变量并重启服务。

从旧版 `.env` 模型配置升级时，先设置 `MODEL_CATALOG_ENCRYPTION_KEY`，应用数据库迁移，然后运行一次 `npm run models:import-env` 将旧 provider 地址、API Key 和各能力选模加密导入数据库。导入成功后，运行时只读后台目录；之后在后台更新模型配置，旧 `.env` 模型变量不再生效。

读者可在 `/sign-up` 注册独立账户，管理收藏、观察清单和资料偏好。启用邮件订阅同步时，在 `.env` 配置 `BEEHIIV_API_KEY` 与 `BEEHIIV_PUBLICATION_ID`；没有这些配置时，订阅申请只记录为待处理状态，不会投递邮件。配置后，订阅与退订会同步 Beehiiv，双重确认仍遵从该 publication 的设置。

`docker compose` 会起六个服务：`db`（PostgreSQL 17）、`rsshub`（汽车信源路由）、`setup`（每次启动先跑数据库迁移和种子数据，然后退出）、`api`、`worker`（抓取、模型处理、定时任务）、`web`（网页）；启用 HTTPS 配置时另起 `caddy`。

### 在中国大陆的服务器上

- 构建时 npm 和 Debian 软件包走国内镜像：`docker compose build --build-arg NPM_REGISTRY=https://registry.npmmirror.com --build-arg DEBIAN_MIRROR=http://mirrors.aliyun.com`，然后 `docker compose up -d`。
- 拉取 Docker 镜像慢，先给 Docker 配置镜像加速。
- 如果 Docker Hub 不可达，可用镜像代理构建和拉取：构建时传 `--build-arg NODE_IMAGE=docker.m.daocloud.io/library/node:24-trixie-slim`，并在 `.env` 设置 `POSTGRES_IMAGE=docker.m.daocloud.io/library/postgres:17-alpine`、`RSSHUB_IMAGE=docker.m.daocloud.io/diygod/rsshub`。
- 海外信源抓不到时，在 `.env` 里设置 `EGRESS_PROXY_URL`：抓信源、图片和模型榜数据时走这个代理，调用模型接口不走。
- 对外提供网站服务需要先完成 ICP 备案，备案号填在 `industry/site.ts` 的 `icp`。

### 配域名和 HTTPS

先把域名解析到服务器，然后在 `.env` 里设置：

```bash
SITE_URL=https://example.com
SITE_DOMAIN=example.com
PORT=127.0.0.1:3000        # 3000 端口只给本机的 Caddy 用，不直接对外
TRUST_PROXY=true           # 访客地址从 Caddy 转来的请求头里读
```

再用带 HTTPS 的方式启动，Caddy 会自动申请和续期证书：

```bash
docker compose --profile https up -d --build
```

已经有 Nginx 的话，不用 Caddy，把站点反向代理到 `http://127.0.0.1:3000`，带上 `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`，并在 `.env` 里设 `TRUST_PROXY=true`。`SITE_URL` 一定要写成读者实际访问的地址：生成的链接、RSS、分享图和 MCP 都用它。

### 更新

```bash
git pull
docker compose up -d --build
```

启动时按编号执行数据库迁移和种子；更新前应备份数据库，并确认新版本需要的数据结构已完成迁移。新版本不提供已删除接口的兼容层。

### 备份

在 `.env` 里配置 `DB_BACKUP_STORE_*`（任何 S3 兼容的对象存储），每天 04:10 自动备份到那里。也可以手动导出：

```bash
docker compose exec -T db pg_dump -U evsir2 evsir2 | gzip > evsir2-$(date +%F).sql.gz
```

EVSir 2.0 使用 Compose 项目名 `evsir2`，数据与旧项目的 Compose 卷隔离。数据都在三个 Docker 卷里：`evsir2_db`（数据库）、`evsir2_data`（上传的图片、图片缓存、本地备份）、`evsir2_caddy`（证书）。`docker compose down` 不会删除它们；`docker compose down -v` 会。

### 看日志

```bash
docker compose logs -f --tail 100 api worker web
```

后台的“运行”页能看到每个定时任务最近的结果，“信源”页能看到每个信源的抓取状况；“行业洞察”页能看到实体图谱索引与主题脉络/趋势概览。

## 花多少钱

- **模型**：每条新资料至少预筛一次；可能入选的再评分两次，入选的还要写标题摘要、打标签、归组，另外还有日报和事件综述。我们用示范信源在本地试跑，第一次导入的 152 条资料一共用了大约 930 次模型调用。之后每天用多少，取决于你的信源每天更新多少条。后台“模型与评测”页能看到每一步的调用次数和输入输出 token 数。
- **付费采集**（X、公众号、Jina）：按请求计费，默认不启用，填了 key 才会用。
- 所有付费服务都有每分钟、每小时、每天的调用上限（后台“设置 → 预算”），超过就暂停，不会一夜之间刷爆账单。填 0 表示立即停用这个服务。

## 不用 Docker

需要 Node.js 24.11 以上和 PostgreSQL 16 或 17。

```bash
npm ci
node scripts/init-env.ts
createdb evsir2
```

在 `.env` 里加上：

```bash
DATABASE_URL=postgres://你的用户名@127.0.0.1:5432/evsir2
API_BASE_URL=http://127.0.0.1:3001
RSSHUB_URL=http://127.0.0.1:1200
```

然后：

```bash
node --env-file=.env scripts/migrate.ts
node --env-file=.env scripts/seed.ts
npm run build -w @evsir/web

node --env-file=.env apps/api/src/main.ts          # 接口，3001 端口
node --env-file=.env apps/worker/src/main.ts       # 后台任务
cd apps/web && NODE_ENV=production node --env-file=../../.env server.ts   # 网页，3000 端口
```

三个进程要一直运行，生产环境用 systemd 或 pm2 守护。

开发时用带热更新的方式：`npm run dev:api`、`npm run dev:worker`、`npm run dev:web`。新建数据库或更新了数据库迁移后，先执行 `npm run db:migrate` 再启动/使用 API；否则依赖新增列的资料写入会失败。开发时想免登录进后台，在 `.env` 里设 `DEV_AUTH_ROLE=admin`（生产环境会拒绝启动）。
