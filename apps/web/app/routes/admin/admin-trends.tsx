import { SITE } from "@evsir/industry/site";
import { Form, Link, useNavigate, useRevalidator, useSearchParams } from "react-router";
import { useEffect, useState } from "react";
import type { TrendReportContent, TrendReportPeriod } from "@evsir/contracts/intelligence";
import type { Route } from "./+types/admin-trends";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, num } from "../../features/admin/format";
import { AdminPage, Badge, Button, ButtonLink, Card, DataTable, Empty, Field, Input, ReasonDialog, Select, Stat, Textarea, Time } from "../../features/admin/ui";

type Direction = "up" | "down" | "flat" | "new";
interface Trend {
  slug: string;
  name: string;
  group: "company" | "field" | "genre";
  description: string;
  recentCount: number;
  previousCount: number;
  changeCount: number;
  changePercent: number | null;
  direction: Direction;
  dailyCounts: Array<{ date: string; count: number }>;
  latestAt: string | null;
}
interface Entry {
  key: string;
  storyPublicId: string | null;
  title: string;
  summary: string | null;
  latestArticleId: string;
  latestAt: string;
  reportCount: number;
}
interface Data {
  generatedAt: string;
  stats: { total: number; rising: number; new: number; falling: number };
  trends: Trend[];
  selected: { trend: Trend; developments: Entry[] } | null;
}

interface ReportRow {
  id: number;
  topicSlug: string;
  topicName: string;
  period: TrendReportPeriod;
  status: "queued" | "running" | "ready" | "failed";
  content: TrendReportContent | null;
  generatedAt: string;
  updatedAt: string;
  model: string | null;
  revision: number;
  origin: string;
  error: string | null;
}

interface ReportData {
  modelCallsEnabled: boolean;
  topics: Array<{ slug: string; name: string }>;
  reports: ReportRow[];
}

type ReportDialog = "generate" | "edit" | "delete" | null;

const DIRECTION: Record<Direction, [string, "ok" | "bad" | "muted" | "accent"]> = {
  up: ["上升", "ok"],
  down: ["回落", "bad"],
  flat: ["持平", "muted"],
  new: ["新出现", "accent"],
};
const GROUP: Record<Trend["group"], string> = { company: "企业主体", field: "行业领域", genre: "内容主题" };

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const slug = url.searchParams.get("slug") ?? "";
  const reportsQuery = slug ? `?slug=${encodeURIComponent(slug)}` : "";
  const [overview, reportData] = await Promise.all([
    adminGet<Data>(request, `/api/admin/trends${url.search}`),
    adminGet<ReportData>(request, `/api/admin/trend-reports${reportsQuery}`),
  ]);
  return { ...overview, reportData };
}

export const meta: Route.MetaFunction = () => [{ title: `趋势 · ${SITE.name} 后台` }];

export default function AdminTrends({ loaderData: d }: Route.ComponentProps) {
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();
  const { run, pending } = useAdminAction();
  const [reportDialog, setReportDialog] = useState<ReportDialog>(null);
  const [reportTarget, setReportTarget] = useState<ReportRow | null>(null);
  const [reportTopic, setReportTopic] = useState(d.selected?.trend.slug ?? d.reportData.topics[0]?.slug ?? "");
  const [reportPeriod, setReportPeriod] = useState<TrendReportPeriod>("thirty_days");
  const [editSummary, setEditSummary] = useState("");
  const [editCompanies, setEditCompanies] = useState("");
  const [editTrendScore, setEditTrendScore] = useState(50);
  const [editOutlook, setEditOutlook] = useState("");
  const pendingReports = d.reportData.reports.some((report) => report.status === "queued" || report.status === "running");
  const selected = d.selected;
  const maxDaily = Math.max(1, ...(selected?.trend.dailyCounts.map((day) => day.count) ?? []));
  const hrefFor = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return `?${next}`;
  };
  const periodLabel: Record<TrendReportPeriod, string> = { seven_days: "7 天", thirty_days: "30 天", ninety_days: "90 天", one_eighty_days: "180 天" };
  const openReportEdit = (report: ReportRow) => {
    if (!report.content) return;
    setReportTarget(report);
    setEditSummary(report.content.summary);
    setEditCompanies(report.content.keyCompanies.join("\n"));
    setEditTrendScore(report.content.trendScore);
    setEditOutlook(report.content.futureOutlook);
    setReportDialog("edit");
  };

  useEffect(() => {
    if (!pendingReports) return;
    const timer = window.setInterval(() => revalidate(), 4000);
    return () => window.clearInterval(timer);
  }, [pendingReports, revalidate]);

  return (
    <AdminPage
      title="趋势"
      subtitle="趋势按 EVSir 当前可见精选内容实时计算，对照最近 7 日与此前 7 日。选择主题可查看日序列和支撑内容。"
      actions={<ButtonLink to="/admin/articles">内容管理</ButtonLink>}
    >
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="有动态主题" value={num(d.stats.total)} />
        <Stat label="上升" value={num(d.stats.rising)} tone={d.stats.rising ? "ok" : undefined} />
        <Stat label="新出现" value={num(d.stats.new)} tone={d.stats.new ? "warn" : undefined} />
        <Stat label="回落" value={num(d.stats.falling)} tone={d.stats.falling ? "warn" : undefined} />
      </div>

      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card title="趋势主题" right={<span>统计于 <Time at={d.generatedAt} /></span>} pad={false}>
          <div className="border-b border-line p-3">
            <Form method="get" className="flex max-w-lg gap-2" preventScrollReset>
              <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder="搜索趋势、主体或领域" aria-label="搜索趋势" />
              <Button type="submit">搜索</Button>
            </Form>
          </div>
          <DataTable
            rows={d.trends}
            rowKey={(row) => row.slug}
            onRowClick={(row) => navigate(hrefFor({ slug: row.slug }), { preventScrollReset: true })}
            empty={sp.get("q") ? "没有匹配的趋势" : "近期没有可见精选内容，暂无趋势数据"}
            columns={[
              { key: "topic", label: "趋势", render: (row) => <Link to={hrefFor({ slug: row.slug })} className="font-medium text-ink hover:text-accent" onClick={(e) => e.stopPropagation()}>{row.name}<span className="mt-0.5 block font-mono text-[10.5px] font-normal text-ink-4">{row.slug}</span></Link> },
              { key: "group", label: "类型", render: (row) => <Badge>{GROUP[row.group]}</Badge> },
              { key: "recent", label: "近 7 日", align: "right", render: (row) => num(row.recentCount) },
              { key: "previous", label: "前 7 日", align: "right", render: (row) => num(row.previousCount) },
              { key: "direction", label: "变化", render: (row) => <span className="inline-flex items-center gap-2"><Badge tone={DIRECTION[row.direction][1]}>{DIRECTION[row.direction][0]}</Badge><span className="num text-[12px] text-ink-3">{row.changeCount > 0 ? "+" : ""}{row.changeCount}{row.changePercent === null ? "" : ` · ${row.changePercent > 0 ? "+" : ""}${row.changePercent}%`}</span></span> },
              { key: "latest", label: "最近动态", render: (row) => <Time at={row.latestAt} /> },
            ]}
          />
        </Card>

        <Card title={selected ? selected.trend.name : "趋势详情"}>
          {selected ? (
            <div>
              <div className="flex flex-wrap items-center gap-2"><Badge>{GROUP[selected.trend.group]}</Badge><Badge tone={DIRECTION[selected.trend.direction][1]}>{DIRECTION[selected.trend.direction][0]}</Badge><span className="font-mono text-[11px] text-ink-4">{selected.trend.slug}</span></div>
              <p className="mt-3 text-[12.5px] leading-relaxed text-ink-3">{selected.trend.description}</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Stat label="最近 7 日" value={num(selected.trend.recentCount)} />
                <Stat label="此前 7 日" value={num(selected.trend.previousCount)} />
              </div>
              <div className="mt-5 rounded-panel bg-bg-sunk/60 p-3 ring-1 ring-line">
                <div className="mb-3 flex items-center justify-between text-[12px] text-ink-3"><span>14 日精选动态</span><span>北京时间</span></div>
                <div className="flex h-32 items-end gap-1">
                  {selected.trend.dailyCounts.map((day) => (
                    <div key={day.date} title={`${day.date} · ${day.count} 条`} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                      <span className="num text-[9px] text-ink-4">{day.count || ""}</span>
                      <div className={`w-full min-w-[3px] rounded-t-sm ${day.date >= selected.trend.dailyCounts[7]?.date ? "bg-accent" : "bg-ink-4/40"}`} style={{ height: `${day.count ? Math.max(5, (day.count / maxDaily) * 78) : 2}px` }} />
                      <span className="text-[8px] text-ink-4">{day.date.slice(5)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between"><h3 className="text-[13px] font-semibold text-ink">相关发展</h3><span className="text-[11.5px] text-ink-4">{selected.developments.length} 条</span></div>
                {selected.developments.length ? <ul className="divide-y divide-line/70">
                  {selected.developments.map((entry) => <li key={entry.key} className="py-3">
                    <Link to={`/admin/articles/${encodeURIComponent(entry.latestArticleId)}`} className="line-clamp-2 text-[12.5px] font-medium text-ink hover:text-accent">{entry.title}</Link>
                    {entry.summary && <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-ink-3">{entry.summary}</p>}
                    <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-ink-4"><Time at={entry.latestAt} /><span>{num(entry.reportCount)} 篇报道</span>{entry.storyPublicId && <Link className="text-accent" to={`/story/${entry.storyPublicId}`}>公开事件</Link>}</div>
                  </li>)}
                </ul> : <Empty>没有关联发展</Empty>}
              </div>
            </div>
          ) : <Empty>从左侧选择一项趋势查看数据与支撑内容</Empty>}
        </Card>
      </div>

      <section className="mt-6">
        <Card title="趋势报告" right={<span>仅在管理员发起后调用模型 · 走后台任务队列与回执</span>} pad={false}>
          <div className="flex flex-wrap items-end gap-3 border-b border-line p-3">
            <div className="min-w-[220px] flex-1"><Field label="趋势主题">
              <Select value={reportTopic} onChange={(event) => setReportTopic(event.target.value)}>
                {d.reportData.topics.map((topic) => <option key={topic.slug} value={topic.slug}>{topic.name}</option>)}
              </Select>
            </Field></div>
            <div className="min-w-[130px]"><Field label="统计周期">
              <Select value={reportPeriod} onChange={(event) => setReportPeriod(event.target.value as TrendReportPeriod)}>
                {Object.entries(periodLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </Field></div>
            <Button disabled={!d.reportData.modelCallsEnabled || !reportTopic || pending !== null} onClick={() => setReportDialog("generate")}>
              {d.reportData.modelCallsEnabled ? "生成趋势报告" : "模型调用已关闭"}
            </Button>
          </div>
          {d.reportData.reports.length === 0 ? <Empty>暂无趋势报告。选择主题和周期后可由后台手动发起生成。</Empty> : (
            <ul className="divide-y divide-line">
              {d.reportData.reports.map((report) => (
                <li key={report.id} className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/trends/${report.topicSlug}`} className="font-semibold text-ink hover:text-accent">{report.topicName}</Link>
                    <Badge>{periodLabel[report.period]}</Badge>
                    <Badge tone={report.status === "ready" ? "ok" : report.status === "failed" ? "bad" : "warn"}>{report.status === "ready" ? "已完成" : report.status === "failed" ? "失败" : report.status === "running" ? "生成中" : "排队中"}</Badge>
                    <span className="ml-auto text-[11px] text-ink-4">{bj(report.generatedAt)} · 修订 v{report.revision}{report.origin === "manual" ? " · 人工修订" : ""}</span>
                  </div>
                  {report.error && <p className="mt-2 text-[12px] text-hot">{report.error}</p>}
                  {report.content && <>
                    <p className="mt-3 text-[13px] leading-relaxed text-ink-2">{report.content.summary}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">{report.content.keyCompanies.map((company) => <span key={company} className="border border-line px-2 py-0.5 text-[11px] text-ink-3">{company}</span>)}</div>
                    {report.content.keyEvents.length > 0 && <ul className="mt-2 space-y-1 text-[12px] text-ink-3">{report.content.keyEvents.map((event) => <li key={event.itemId}><Link to={`/items/${encodeURIComponent(event.itemId)}`} className="hover:text-accent">{event.title}</Link><span className="ml-2 text-ink-4">{event.sourceName}</span></li>)}</ul>}
                    {report.content.futureOutlook && <p className="mt-2 border-l-2 border-accent/50 pl-3 text-[12px] leading-relaxed text-ink-3"><span className="font-semibold text-ink-2">前瞻：</span>{report.content.futureOutlook}</p>}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-ink-4">趋势强度 <span className="mono text-ink-2">{report.content.trendScore}</span>{report.model ? ` · ${report.model}` : ""}</span>
                      {report.status !== "queued" && report.status !== "running" && <span className="flex gap-2"><Button size="sm" onClick={() => openReportEdit(report)}>编辑</Button><Button size="sm" tone="danger" onClick={() => { setReportTarget(report); setReportDialog("delete"); }}>删除</Button></span>}
                    </div>
                  </>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>
      <p className="mt-4 text-[11.5px] leading-relaxed text-ink-4">趋势来源于精选报道的主题标签和实体标签；页面打开只读取当前 14 日日序列，不调用模型或刷新采集任务。</p>

      <ReasonDialog
        open={reportDialog !== null}
        title={reportDialog === "generate" ? "生成趋势报告" : reportDialog === "edit" ? "编辑趋势报告" : "删除趋势报告"}
        description={reportDialog === "generate" ? "会通过现有 report 能力提交 worker，产生一次带回执的模型调用。自动抓取和定时调度不受影响。" : reportDialog === "edit" ? "人工修订会保留上一版内容并写入审计记录。" : "删除后会同时删除这份报告的历史修订，操作将写入审计记录。"}
        confirmLabel={reportDialog === "generate" ? "加入生成队列" : reportDialog === "edit" ? "保存修订" : "确认删除"}
        danger={reportDialog === "delete"}
        busy={pending !== null}
        onClose={() => setReportDialog(null)}
        onSubmit={async (reason) => {
          if (reportDialog === "generate") {
            const result = await run("POST", "/api/admin/trend-reports/generate", { topicSlug: reportTopic, period: reportPeriod, reason }, { label: `trend-report:${reportTopic}:${reportPeriod}`, success: "趋势报告已进入生成队列" });
            return result !== null;
          }
          if (!reportTarget) return false;
          if (reportDialog === "edit" && reportTarget.content) {
            const content = { ...reportTarget.content, summary: editSummary.trim(), keyCompanies: editCompanies.split("\n").map((company) => company.trim()).filter(Boolean).slice(0, 8), trendScore: Number(editTrendScore), futureOutlook: editOutlook.trim() };
            const result = await run("PATCH", `/api/admin/trend-reports/${reportTarget.id}`, { content, reason }, { label: `trend-report-edit:${reportTarget.id}`, success: "趋势报告已修订" });
            return result !== null;
          }
          if (reportDialog === "delete") {
            const result = await run("DELETE", `/api/admin/trend-reports/${reportTarget.id}`, { reason }, { label: `trend-report-delete:${reportTarget.id}`, success: "趋势报告已删除" });
            return result !== null;
          }
          return false;
        }}
      >
        {reportDialog === "generate" && <>
          <Field label="趋势主题"><Select value={reportTopic} onChange={(event) => setReportTopic(event.target.value)}>{d.reportData.topics.map((topic) => <option key={topic.slug} value={topic.slug}>{topic.name}</option>)}</Select></Field>
          <Field label="统计周期"><Select value={reportPeriod} onChange={(event) => setReportPeriod(event.target.value as TrendReportPeriod)}>{Object.entries(periodLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        </>}
        {reportDialog === "edit" && reportTarget?.content && <>
          <Field label="趋势摘要"><Textarea rows={4} value={editSummary} onChange={(event) => setEditSummary(event.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="关键公司（每行一项）"><Textarea rows={4} value={editCompanies} onChange={(event) => setEditCompanies(event.target.value)} /></Field>
            <Field label="趋势强度 0–100"><Input type="number" min="0" max="100" value={editTrendScore} onChange={(event) => setEditTrendScore(Number(event.target.value))} /></Field>
          </div>
          <Field label="前瞻与待验证事项"><Textarea rows={4} value={editOutlook} onChange={(event) => setEditOutlook(event.target.value)} /></Field>
        </>}
        {reportDialog === "delete" && reportTarget && <p className="text-[13px] text-ink-3">{reportTarget.topicName} · {periodLabel[reportTarget.period]} · 修订 v{reportTarget.revision}</p>}
      </ReasonDialog>
    </AdminPage>
  );
}
