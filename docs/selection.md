# 精选与校准

## 一条资料怎么变成精选

1. **收进来**：统一材料层按身份键去重并记录来源发现和 revision。只有标题或订阅摘要的材料，按信源配置先抓原文正文再判断。
2. **预筛**（`prefilter.md`）：汽车与新能源内容宽进；普通手机/消费电子更新在没有汽车关联时拦截。重大手机/数码行业事件（如实质技术突破、监管变化、供应链冲击或市场格局变化）仍可进入评分；`BLOCK` 不公开，`PASS` 和证据不足的 `UNKNOWN` 继续评分。
3. **四维评分**（`selection-score.md`）：两个独立评分调用分别给 `importance`、`novelty`、`trend`、`recency` 打 0–100 分。每个维度先对两次结果求平均，再按 40%/20%/20%/20% 计算总分。两个调用各自保留 receipt 与原始分项。
4. **发布状态**：默认总分达到 60 自动发布；40–59 进入待审核；低于 40 为草稿。默认达到 85 自动精选。`autoPublishScore` 与 `autoFeatureScore` 可在后台设置；精选条目仍须通过 AIHOT publication 的可见性、素材完整性与归组释放规则。
5. **写标题摘要**：达到自动发布阈值或超过 `understandFloor` 的内容走 `understand`，生成中文标题、摘要、推荐理由和标签；较低分内容走轻量摘要流程。
6. **结构化**（`structure.md`）：分类、标签、主体和事实框架与评分并行抽取，供主题和事件归组使用。
7. **归组与发布**（`group-*.md`）：不同来源报道归入事实/事件；精选条目等待归组完成或 180 秒释放，避免同一件事先冒出多条。日报、周报、月报继续消费统一 publication 结果。

汽车与新能源仍是评分核心。重大手机/数码行业事件可继续通过预筛并按实际行业影响评分；同等证据和影响规模下，直接影响汽车产业的事件优先级更高。普通机型更新、参数稿和常规评测若无汽车关联，不进入评分。此规则通过预筛和评分提示词落实，不改变四维公式、自动发布/精选阈值或信源抓取频率。

每一步的提示词都在 `industry/prompts/`，改提示词不用改代码。提示词的版本就是它内容的哈希：改了提示词，之后的新资料按新版判断，已经判过的不会重算。

## 分数、状态和默认值：`industry/selection.ts`

```ts
export const SELECTION = {
  autoPublishScore: 60,
  autoFeatureScore: 85,
  reviewFloor: 40,
  understandFloor: 50,
  weights: { importance: 0.4, novelty: 0.2, trend: 0.2, recency: 0.2 },
};
```

信源 tier 继续作为出处信息和评测分层保存；最终自动发布/精选使用 EVSir 的两个阈值。默认值沿用 EVSir 设置，汽车领域上线前仍应使用标注样本校准。

## 校准

### 1. 准备样本集

从你自己的信源里挑 100–200 条资料，一条一条标“该选 / 不该选”，存成 `.data/gold.jsonl`（`.data/` 不进 Git）。每行一条：

```json
{"caseId":"evsir-001","material":{"title":"原文标题","originalTitle":null,"publishedAt":"2026-09-29T09:00:00+08:00","sourceName":"信源名称","bodyZh":null,"bodyOriginal":"正文……"},"sourceFacts":{"sourceKind":"rss","sourceTier":"T2","firstParty":false,"language":"zh"},"samplingContext":{"benchmarkSplit":"development","samplingStratum":"vehicle_launch"},"gold":{"decision":"select"}}
```

| 字段 | 说明 |
|---|---|
| `caseId` | 唯一编号 |
| `material` | 标题、原标题、发布时间、信源名、正文（中文正文放 `bodyZh`，原文放 `bodyOriginal`，有一个就行） |
| `sourceFacts` | 信源类型、分级、是否一手、语言。分级作为样本分层和出处元数据 |
| `samplingContext` | 可选。`benchmarkSplit` 分开发集和留出集，`samplingStratum` 是你自己的分组（比如“新规”“判决”“营销”），看错在哪一类 |
| `gold.decision` | `select` 该选，`reject` 不该选，`either` 两可（不计入准确率） |

`industry/gold.example.jsonl` 有两条示例。

几条建议：

- 多放**难例**：差一点就该选、差一点就不该选的，覆盖新车发布、召回、智驾测试、电池进展、价格战、软文和重复报道等不同类型。一眼就能判断的放太多，准确率会虚高。
- 分出一部分做**留出集**（`benchmarkSplit: "holdout"`），调提示词只看开发集，最后再用留出集检查一遍，免得把提示词调成只会做这几道题。
- 标注的人最好就是以后读这个站的人，或者和他们口味一致的人。

### 2. 跑评测

```bash
node --env-file=.env scripts/eval-selection.ts --gold .data/gold.jsonl --split development --label "第一版评分标准"
```

对每条样本跑一遍预筛和两次评分，输出：

- 准确率、查准率（选出来的有多少是对的）、查全率（该选的有多少选上了）；
- 精选阈值从 40 到 90 每隔 2 分，各自会得到什么结果；自动发布阈值仍以当前后台配置为前提；
- 判错的条目，完整报告写到 `.data/eval/`，同时导入后台 SelectBench。

常用参数：`--models default,deepseek-flash` 同批比较几个模型，`--n 200` 最多抽多少条，`--split holdout` 只跑留出集。同样的输入和提示词再跑不会重复调用模型（有回执复用），只有改过的部分才会产生新调用。

### 3. 看错例，改标准，再跑

在后台 SelectBench 里逐条看判错的资料和模型给的理由：

- 该选没选上，多半是评分标准里没说清它为什么重要：在 `selection-score.md` 里把这类价值写进“必须正常评价”的部分，给出例子。
- 不该选却选上了，多半是噪声没压住：写进“必须压住”的部分。
- 整体偏松或偏紧，而判错条目的四维总分都贴近阈值，再调后台的自动发布/精选阈值。

先改标准，再动门槛：门槛只能整体移动，解决不了“哪一类判错了”。每改一次跑一遍，SelectBench 里能看到每一版的对比。

## 换模型

后台“模型与评测”页能看到每一步当前用哪个模型、近期的成功率、耗时和 token 用量，也能直接切换（只影响之后的新任务）。换评分模型之前，先用 `--models` 在同一批样本上比一比。
