import { useState } from "react";
import { SITE } from "@evsir/industry/site";
import { CATEGORY_KEYS, CATEGORY_LABELS } from "@evsir/contracts/taxonomy";
import { Form, Link, useNavigate, useSearchParams } from "react-router";
import type { Route } from "./+types/articles";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, num } from "../../features/admin/format";
import { VISIBILITY_LABEL } from "../../features/admin/labels";
import { AdminPage, Badge, Button, Card, DataTable, FilterChips, Input, Pager, ReasonDialog, Select, Stat, Time } from "../../features/admin/ui";

interface ArticleRow {
  id: string;
  title: string;
  summary: string | null;
  url: string;
  source: string;
  source_id: string;
  discovered_at: string;
  processing_state: string;
  processing_error: string | null;
  processing_queued_at: string | null;
  body_status: string;
  visibility: string | null;
  eligible: boolean | null;
  selected: boolean | null;
  override_version: number;
  score: number | null;
  category: string | null;
  publish_status: string | null;
  headline_eligible: boolean;
  headline_rank: number | null;
  is_headline: boolean;
}

interface ArticlesData {
  page: number;
  limit: number;
  total: number;
  counts: Record<"all" | "selected" | "review" | "draft" | "headline" | "new" | "analyzed" | "skipped" | "failed" | "blocked", number>;
  rows: ArticleRow[];
}

const PROCESSING: Record<string, [string, "ok" | "warn" | "bad" | "muted"]> = {
  new: ["待处理", "warn"],
  analyzed: ["已处理", "ok"],
  skipped: ["已跳过", "muted"],
  failed: ["处理失败", "bad"],
  blocked: ["已拦截", "muted"],
};
const PUBLICATION: Record<string, [string, "ok" | "warn" | "muted"]> = {
  published: ["已发布", "ok"],
  pending_review: ["待审核", "warn"],
  draft: ["草稿", "muted"],
};

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  return adminGet<ArticlesData>(request, `/api/admin/content${url.search}`);
}

export const meta: Route.MetaFunction = () => [{ title: `内容管理 · ${SITE.name} 后台` }];

export default function Articles({ loaderData: d }: Route.ComponentProps) {
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const { run, pending } = useAdminAction();
  const [featureTarget, setFeatureTarget] = useState<ArticleRow | null>(null);
  const [headlineTarget, setHeadlineTarget] = useState<ArticleRow | null>(null);
  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(sp);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    navigate(`?${next}`, { preventScrollReset: true });
  };

  return (
    <AdminPage
      title="内容管理"
      subtitle="按信源、处理状态和发布状态浏览情报。打开单条内容可查看采集、修订、AI 判选、事件归组与公开投影的完整处理链路。"
    >
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="全部内容" value={num(d.counts.all)} />
        <Stat label="待处理" value={num(d.counts.new)} />
        <Stat label="待审核" value={num(d.counts.review)} tone={d.counts.review ? "warn" : undefined} />
        <Stat label="处理失败" value={num(d.counts.failed)} tone={d.counts.failed ? "bad" : "ok"} />
        <Stat label="已精选" value={num(d.counts.selected)} />
      </div>

      <Card pad={false}>
        <div className="space-y-3 border-b border-line p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <FilterChips
              param="scope"
              options={[
                { value: "", label: "全部", count: d.counts.all },
                { value: "selected", label: "精选", count: d.counts.selected },
                { value: "headline", label: "头条候选", count: d.counts.headline },
                { value: "review", label: "待审核", count: d.counts.review },
                { value: "draft", label: "草稿", count: d.counts.draft },
              ]}
            />
            <span className="text-[12.5px] text-ink-4">共 {num(d.total)} 条 · 第 {d.page} 页</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Form method="get" className="flex w-full max-w-md gap-2" preventScrollReset>
              {["scope", "state", "category"].map((key) => sp.get(key) && <input key={key} type="hidden" name={key} value={sp.get(key)!} />)}
              <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder="标题、内容 ID、原文链接" aria-label="搜索内容" />
              <Button type="submit" tone="primary">搜索</Button>
            </Form>
            <FilterChips
              param="state"
              options={[
                { value: "", label: "全部状态" },
                { value: "new", label: "待处理", count: d.counts.new },
                { value: "analyzed", label: "已处理", count: d.counts.analyzed },
                { value: "failed", label: "失败", count: d.counts.failed },
                { value: "skipped", label: "已跳过", count: d.counts.skipped },
                { value: "blocked", label: "已拦截", count: d.counts.blocked },
              ]}
            />
            <Select aria-label="内容分类" className="!w-auto" value={sp.get("category") ?? ""} onChange={(e) => setParam("category", e.target.value)}>
              <option value="">全部分类</option>
              {CATEGORY_KEYS.map((key) => <option key={key} value={key}>{CATEGORY_LABELS[key]}</option>)}
            </Select>
          </div>
        </div>

        <DataTable
          rows={d.rows}
          rowKey={(row) => row.id}
          onRowClick={(row) => navigate(`/admin/articles/${encodeURIComponent(row.id)}`)}
          empty={sp.size ? "没有符合条件的内容" : "暂无内容；采集和自动处理由 EVSir 后台任务按原有计划执行。"}
          columns={[
            {
              key: "title",
              label: "内容",
              render: (row) => (
                <div className="min-w-[300px]">
                  <Link to={`/admin/articles/${encodeURIComponent(row.id)}`} className="line-clamp-2 font-medium text-ink hover:text-accent" onClick={(e) => e.stopPropagation()}>{row.title}</Link>
                  {row.summary && <div className="mt-1 line-clamp-2 text-[12px] text-ink-3">{row.summary}</div>}
                  <div className="mt-1 font-mono text-[10.5px] text-ink-4">{row.id}</div>
                  {row.processing_error && <div className="mt-1 line-clamp-1 text-[11.5px] text-hot" title={row.processing_error}>{row.processing_error}</div>}
                </div>
              ),
            },
            { key: "source", label: "信源", render: (row) => <Link to={`/admin/sources/${encodeURIComponent(row.source_id)}`} className="whitespace-nowrap text-ink-2 hover:text-accent" onClick={(e) => e.stopPropagation()}>{row.source}</Link> },
            {
              key: "state",
              label: "处理状态",
              render: (row) => {
                const [label, tone] = PROCESSING[row.processing_state] ?? [row.processing_state, "muted" as const];
                return <div className="flex flex-wrap gap-1">{row.processing_queued_at && row.processing_state === "new" && <Badge tone="info">排队中</Badge>}<Badge tone={tone}>{label}</Badge><Badge tone={row.body_status === "ok" ? "muted" : "warn"}>正文 {row.body_status}</Badge></div>;
              },
            },
            {
              key: "publication",
              label: "发布状态",
              render: (row) => {
                const current = row.publish_status ? PUBLICATION[row.publish_status] : null;
                return <div className="flex flex-wrap gap-1">{current && <Badge tone={current[1]}>{current[0]}</Badge>}{row.selected && <Badge tone="accent">精选</Badge>}{row.visibility && row.visibility !== "public" && <Badge tone="warn">{VISIBILITY_LABEL[row.visibility] ?? row.visibility}</Badge>}</div>;
              },
            },
            { key: "category", label: "分类 / 分数", render: (row) => <span className="whitespace-nowrap text-[12.5px]">{row.category ? CATEGORY_LABELS[row.category as keyof typeof CATEGORY_LABELS] ?? row.category : "未分类"}{row.score !== null && <span className="num ml-2 text-ink-3">{row.score}</span>}</span> },
            { key: "date", label: "发现时间", render: (row) => <Time at={row.discovered_at} title={bj(row.discovered_at, true)} /> },
            {
              key: "feature",
              label: "精选 / 头条",
              align: "right",
              render: (row) => (
                <div className="flex min-w-[132px] flex-col items-end gap-1.5">
                  <Button
                    size="sm"
                    tone={row.selected ? "secondary" : "primary"}
                    disabled={!row.selected && !(row.eligible && row.visibility === "public")}
                    title={!row.selected && !row.eligible ? "内容尚未进入公开池" : undefined}
                    onClick={(event) => { event.stopPropagation(); setFeatureTarget(row); }}
                  >
                    {row.selected ? "移出精选" : "加入精选"}
                  </Button>
                  {(row.headline_eligible || row.is_headline) && (
                    <Button
                      size="sm"
                      tone={row.is_headline ? "secondary" : "primary"}
                      onClick={(event) => { event.stopPropagation(); setHeadlineTarget(row); }}
                    >
                      {row.is_headline ? "取消头条" : `设为头条 · 第 ${row.headline_rank} 名`}
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </Card>
      <Pager page={d.page} hasMore={d.page * d.limit < d.total} />
      <ReasonDialog
        open={!!featureTarget}
        title={featureTarget?.selected ? "移出精选" : "手动加入精选"}
        description={featureTarget?.selected
          ? "清除人工精选覆盖，恢复模型自动精选判断。"
          : "手动加入精选会绕过自动精选分数门槛，不修改 AI 评分；仅适用于已公开且可进入公开池的内容。"}
        confirmLabel={featureTarget?.selected ? "移出精选" : "加入精选"}
        busy={pending === `feature:${featureTarget?.id}:${!featureTarget?.selected}`}
        onClose={() => setFeatureTarget(null)}
        onSubmit={async (reason) => {
          if (!featureTarget) return false;
          const featured = !featureTarget.selected;
          return (await run("POST", `/api/admin/content/${encodeURIComponent(featureTarget.id)}/featured`, {
            featured,
            reason,
            version: featureTarget.override_version,
          }, { label: `feature:${featureTarget.id}:${featured}`, success: featured ? "已手动加入精选" : "已恢复自动精选判断" })) !== null;
        }}
      />
      <ReasonDialog
        open={!!headlineTarget}
        title={headlineTarget?.is_headline ? "取消今日头条" : "设为今日头条"}
        description={headlineTarget?.is_headline
          ? "取消后，首页将恢复按时间展示精选情报。"
          : `该内容当前位列今日精选第 ${headlineTarget?.headline_rank ?? "—"} 名。设为头条后，它会在首页头条位置展示，并替换当前头条。`}
        confirmLabel={headlineTarget?.is_headline ? "取消头条" : "设为头条"}
        busy={pending === `headline:${headlineTarget?.id}:${!headlineTarget?.is_headline}`}
        onClose={() => setHeadlineTarget(null)}
        onSubmit={async (reason) => {
          if (!headlineTarget) return false;
          const headline = !headlineTarget.is_headline;
          return (await run("POST", `/api/admin/content/${encodeURIComponent(headlineTarget.id)}/headline`, {
            headline,
            reason,
          }, { label: `headline:${headlineTarget.id}:${headline}`, success: headline ? "已设为今日头条" : "已取消今日头条" })) !== null;
        }}
      />
    </AdminPage>
  );
}
