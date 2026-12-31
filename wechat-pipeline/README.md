# EVSir 公众号内容生产流（`wechat-pipeline`）

独立本地工具目录，**零改动 EVSir 2.0 主站代码**，直接调用 `https://evsir.vip` 的公开 API（趋势雷达、热点事件、实体图谱、日报、检索池），完成从**数据选品 → 证据打包 → 大模型成稿 → 微信公众号排版 HTML（自动套用 `../公众号通栏/` 素材）**的全链路生产。

## 本地工作台

双击「启动EVSir公众号工作台.command」，或在本目录运行 `node studio.ts` 后进入 http://127.0.0.1:4399 。

首页「一站式工作台」按北京时间展示待办、逾期任务、生产日报、热门事件、产业图谱和信号。点击标题选用话题，点击「图卡」直接生成系列，无需模型调用。在「原报排版」中使用正式站导读与各板块全部条目，或使用「生成简报」做分拣与加工。日报固定来自 https://evsir.vip/api/site/reports/daily/YYYY-MM-DD 。

日报简报统一以「EVSir 日报 | 日期」为标题。打开简报草稿时，编辑器从对应日期的生产日报加载所选报道的信源配图，点击图片即可插入正文。已有简报也会按保存的报道链接或标题恢复配图。

「图卡与配文」提供逐页编辑、复制小红书配文、单张 PNG 以及整套 ZIP。图片规格 1080 × 1440。编辑页面还可把当前卡片插入正文。导出前检查配文和卡片文字，两者可以独立编辑。图卡在浏览器本地绘制，打包使用随工具附带的 fflate 0.7.3（MIT，见 ui/vendor/fflate.LICENSE）。

1. 选题。点击 EVSir 推荐项或输入关键词，也可直接打开最近草稿。
2. 成稿。默认产业研究，可填写研究问题。需要限定材料时先点「筛选报道」，再生成初稿。报告围绕判断、来源、口径、产业影响与跟踪指标展开，按资料量决定篇幅。
3. 编辑排版。在正文点选段落，点击左侧图片或从位置菜单指定段落。已用图片可移动或移除。可粘贴、拖入或选择 4 MB 内的 EVSir 图表，默认署名 EVSir。选择文字可加粗，段落可设为标题、引用或列表。实时预览不写盘，点击保存或进入发布时落盘。请保留 output/.images。
4. 发布。复制标题与正文，在微信公众平台检查排版、图片和封面后发布，再回工作台标记状态。

离线回归测试使用 `node --test studio.test.ts`。下面保留 CLI 用法和历史迭代记录，旧版的固定字数和勾选配图流程已停用。

## 1. 首次配置（1 分钟）

需要 Node.js 24+（本仓库已使用 Node 24.11+，零外部依赖，无需 `npm install`）。

```bash
cp wechat-pipeline/.env.example wechat-pipeline/.env
```

编辑 `wechat-pipeline/.env`，填入你的大模型 API Key（兼容 DeepSeek、阿里百炼、Moonshot、OpenAI、OpenRouter 等任意 OpenAI 格式接口）：

```env
EVSIR_BASE_URL=https://evsir.vip
LLM_API_BASE_URL=https://api.deepseek.com/v1
LLM_API_KEY=你的密钥
LLM_MODEL=deepseek-chat
WECHAT_BANNER_STYLE=compact
```

> 可选：如果你在 `evsir.vip` 登录了高级会员，把浏览器 Cookie 填到 `EVSIR_COOKIE` 中，脚本会自动解锁周报、月报与完整新闻脉络接口；不填也能正常跑通公开情报模式。

## 2. 每 2~3 天一更的标准操作流

### 第一步：拉取选题雷达单（看数据选品，不拍脑袋）

```bash
node wechat-pipeline/cli.ts radar
```

会在 `wechat-pipeline/output/` 生成当天雷达单，列出头条信号、近 7~14 日趋势飙升词、热点聚类事件（附带 `--story` ID）和活跃实体。

### 第二步：一键全链路出稿（拉证据 + 调模型 + 生成公众号 HTML）

按栏目任选其一：

```bash
# 1. 「信号拐点」冲爆款（推荐注入你的核心主张 --thesis）
node wechat-pipeline/cli.ts generate \
  --column signal \
  --topic "换电" \
  --thesis "增程的未来是纯电，纯电的未来是换电"

# 2. 「图谱拆局」吃转发与收藏
node wechat-pipeline/cli.ts generate --column graph --topic "比亚迪"

# 3. 「EVSir 周期信号榜」做周度留存
node wechat-pipeline/cli.ts generate --column digest

# 4. 「小绿书图文卡片」做微信推荐流冷启动
node wechat-pipeline/cli.ts generate --column cards --topic "固态电池"
```

> 如果想先看证据包和 Prompt 再决定是否调用模型，加上 `--dry-run` 参数即可。

### 第三步：人工精修 20% 并复制到公众号后台

1. 在 `wechat-pipeline/output/` 打开生成的 `*-wechat.html` 预览效果（已自动嵌入顶部/底部通栏和 `evsir.vip` 数据来源卡片）。
2. 如果你手动修改了对应的 `.md` 初稿（例如精修标题和开头前 3 句），运行下面命令一键重新渲染 HTML：

```bash
node wechat-pipeline/cli.ts render --input wechat-pipeline/output/你的文件.md
```

3. 在浏览器中点击预览页右上角 **「一键复制到公众号后台」**，直接粘贴到微信公众平台编辑器即可。

## 新增命令（2026-12-13 深化 B/C/D）

```bash
node wechat-pipeline/cli.ts select                     # 三指标交叉选品推荐单
node wechat-pipeline/cli.ts brief [--date YYYY-MM-DD]  # 日报简报（与日报并行的新栏目）
node wechat-pipeline/cli.ts pack --topic "换电"         # 证据包 v2：30天时间线+同事件合并+证据编号
node wechat-pipeline/cli.ts card --topic "换电网络"     # 品牌图卡 HTML（黄黑版式）
node wechat-pipeline/cli.ts verify --input 草稿.md --pack 证据包.md  # 成稿核查
```

- `generate` 已复用证据包 v2，成稿后自动生成 `<prefix>-verify.md` 核查报告；
  `brief` 的 AI 解构正文同样自动核查。核查为纯文本比对，无大模型 key 也可跑。
- 图卡输出自包含 HTML（logo lockup 已 base64 嵌入）。PNG 渲染：VM 无浏览器，
  在 Mac 浏览器打开 HTML 截图即可，或后续接渲染管线；未引入重型依赖。

## 2026-12-13 改造（与 Space 版同步：篇幅 / 信源配图 / 读者面零编号 / 选题选中态）

- **篇幅**：深度稿正文目标 1800–2500 字（`src/prompts.ts` 结构配额：反常识开头/30天脉络逐节点/反差对照/对比表逐行解读/数据引语算账/主张落点/结尾留白）。`generate`（CLI 与工作台）生成后校验字数，不足 1800 自动用未用证据补写一轮（`src/article.ts` `ensureArticleLength`），仍不足在稿件文件以内部注释 + UI 标注「证据不足以支撑目标篇幅」及缺口，不硬凑。日报简报必读条目改为每条完整解构（核心事实/为何重要/信号研判，180~260 字/条）。
- **信源配图**：`pack` 从 pool `media[]` 与日报 `thumbnail` 摘图（v1/story 无图，1x1 占位过滤），证据包 JSON/MD 带配图清单（URL/证据编号/信源名/回链）。工作台精修区勾选插入文首/文中/文末/指定段落后，自动带「图源」标注与回链；通栏 HTML 抓图转 base64 内嵌，抓取失败出占位提示不静默丢图。接口：`POST /api/images`（按 packFilename 或草稿名取可选图），`POST /api/render` 接受 `selectedImages`。
- **读者面零编号**：正文预览/通栏 HTML/导出不出现 `[E数字]` 与内部术语，残留编号按证据包转自然归因（「据《XX》报道」）或去除，文末附「数据来源：EVSir（evsir.vip）及所引信源」清单；存量旧稿打开/复制同样清洗（文件保存时落清洗版）。核查报告新增通读校对节（错字/病句/残留编号/内部术语，规则层无 key 可跑，有 key 另加模型通读）。
- **选题选中态**：推荐单选中高亮只跟随实际点选一项，初始无预置高亮。

## 2026-12-13 自动工作流（与 Space 版同步：五栏目周期 + 今日待发队列 + 多渠道版本）

- **发布周期**：日报简报每天、信号拐点每 2 天（锚点 2026-12-13）、图谱拆局每 3 天
  （锚点 2026-12-14）、周期信号榜每周一、小绿书图文卡片每天。配置存
  `output/workflow-config.json`（工作台「今日工作流」页可改频次/锚点/周几），
  队列状态存 `output/workflow-state.json`，重启不丢。到期未做标逾期保留，不自动生成。
- **今日工作流**（工作台首页）：按周期列出到期栏目，每项带话题推荐
  （三指标推荐单/趋势榜/日报必读），点选话题 + 可选主张一键生成，自动保存稿件箱并挂队列；
  附未来 7 天排期与最近完成记录。公众号只到「复制公众号通栏 HTML」就绪，
  手动发表后点「标记已发布」，工作台绝不自动发表。
- **多渠道版本**：每篇自动保存公众号通栏 HTML、小红书文案（标题+摘要+话题标签）、
  头条号版（标题+正文+数据来源行），队列/精修/草稿箱均可一键复制；
  小绿书同步生成品牌图卡 HTML（PNG 在 Mac 浏览器打开截图）。
- CLI 核对周期：`node wechat-pipeline/cli.ts queue [--date YYYY-MM-DD]`。

### 公众号新闻图谱

在一站式工作台筛选分类、实体类型，搜索中心实体，点击外围对象可以继续查看。用「生成图谱解读」结合近七天相关报道生成产业分析卡片及带信源链接的配文，需配置模型；卡片与配文可编辑。用「图谱拆局」基于选题材料撰写公众号文章，或用「插入当前稿」加入原始图表。蓝线表示与中心同篇出现，灰线表示外围对象间也有共同报道。每个分支按去重文章数统计，多组可重叠。占比的分母是提及中心实体的精选文章数。图谱统计区间与近七天相关报道检索范围分别计算。生成内容发布前请结合原文核对。
