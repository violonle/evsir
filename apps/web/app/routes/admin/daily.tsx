import { SITE } from "@evsir/industry/site";
import { CATEGORIES } from "@evsir/industry/taxonomy";
import { useEffect, useState } from "react";
import { Form, Link, useNavigate, useSearchParams } from "react-router";
import type { Route } from "./+types/daily";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, num } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Field, Input, Pager, ReasonDialog, Select, Textarea } from "../../features/admin/ui";

interface DailyEntry {
  itemId: string;
  factId?: string | null;
  storyPublicId?: string | null;
  title: string;
  summary: string;
  sourceName: string;
  sourceUrl: string;
  sourceId: string;
  sourceIcon?: string | null;
  firstParty: boolean;
  role: string;
  score: number | null;
  publishedAt: string;
  [key: string]: unknown;
}
interface DailySection { label: string; items: DailyEntry[]; [key: string]: unknown }
interface DailyContent {
  date: string;
  lead: { title: string; leadParagraph: string } | null;
  highlights: string[];
  sections: DailySection[];
  flashes: DailyEntry[];
  [key: string]: unknown;
}
interface DailySummary { id: number; key: string; title: string; itemCount: number; generatedAt: string; updatedAt: string; model: string | null; revision: number; origin: string }
interface DailyIndex { page: number; limit: number; total: number; modelCallsEnabled: boolean; reports: DailySummary[] }
interface DailyReport { id: number; key: string; windowStart: string; windowEnd: string; content: DailyContent; generatedAt: string; updatedAt: string; model: string | null; revision: number; origin: string }
interface ArticleChoice extends DailyEntry { category: string | null; section: string }

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const index = await adminGet<DailyIndex>(request, `/api/admin/reports/daily${url.searchParams.get("page") ? `?page=${encodeURIComponent(url.searchParams.get("page")!)}` : ""}`);
  const key = url.searchParams.get("key") ?? index.reports[0]?.key ?? null;
  const report = key ? await adminGet<DailyReport>(request, `/api/admin/reports/daily/${encodeURIComponent(key)}`) : null;
  return { index, report };
}

export const meta: Route.MetaFunction = () => [{ title: `日报管理 · ${SITE.name} 后台` }];

function originLabel(origin: string) {
  return origin === "model" ? "模型生成" : origin === "manual" ? "人工编辑" : "导入";
}

export default function DailyAdmin({ loaderData }: Route.ComponentProps) {
  const { index, report } = loaderData;
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const { run, pending } = useAdminAction();
  const [draft, setDraft] = useState<DailyContent | null>(report?.content ?? null);
  const [savingOpen, setSavingOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [addSection, setAddSection] = useState<string | null>(null);
  const [articleQuery, setArticleQuery] = useState("");
  const [articleCategory, setArticleCategory] = useState("");
  const [articlePage, setArticlePage] = useState(1);
  const [articleResults, setArticleResults] = useState<{ articles: ArticleChoice[]; total: number; limit: number } | null>(null);
  const [articleLoading, setArticleLoading] = useState(false);

  useEffect(() => {
    setDraft(report?.content ?? null);
    setAddSection(null);
  }, [report?.key, report?.revision]);

  async function loadArticles(page = articlePage) {
    setArticleLoading(true);
    const params = new URLSearchParams({ page: String(page) });
    if (articleQuery.trim()) params.set("q", articleQuery.trim());
    if (articleCategory) params.set("category", articleCategory);
    try {
      const response = await fetch(`/api/admin/reports/daily/articles?${params}`, { cache: "no-store" });
      const result = await response.json() as { articles?: ArticleChoice[]; total?: number; limit?: number };
      if (response.ok) setArticleResults({ articles: result.articles ?? [], total: result.total ?? 0, limit: result.limit ?? 40 });
    } finally {
      setArticleLoading(false);
    }
  }

  function searchArticles(event: React.FormEvent) {
    event.preventDefault();
    setArticlePage(1);
    void loadArticles(1);
  }

  function removeEntry(sectionLabel: string, itemId: string) {
    setDraft((current) => current ? {
      ...current,
      highlights: current.highlights.filter((id) => id !== itemId),
      sections: current.sections.map((section) => section.label === sectionLabel
        ? { ...section, items: section.items.filter((item) => item.itemId !== itemId) }
        : section),
    } : current);
  }

  function addEntry(article: ArticleChoice) {
    if (!draft || !addSection) return;
    const { category: _category, section: _section, ...entry } = article;
    const target = draft.sections.find((section) => section.label === addSection);
    setDraft({
      ...draft,
      sections: target
        ? draft.sections.map((section) => section.label === addSection && !section.items.some((item) => item.itemId === entry.itemId)
          ? { ...section, items: [...section.items, entry] }
          : section)
        : [...draft.sections, { label: addSection, items: [entry] }],
    });
    setAddSection(null);
    setArticleResults(null);
  }

  const searchCategoryList = CATEGORIES;
  const pages = Math.max(1, Math.ceil((articleResults?.total ?? 0) / (articleResults?.limit ?? 40)));
  return (
    <AdminPage
      title="日报管理"
      subtitle="维护 EVSir 日报与版本记录。页面读取不触发生成；人工生成会单独调用现有报告模型。"
      actions={<Button tone="primary" disabled={!index.modelCallsEnabled} onClick={() => setGenerateOpen(true)}>{index.modelCallsEnabled ? "生成今日日报" : "模型调用已关闭"}</Button>}
    >
      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <Card title="日报列表" right={<span>共 {num(index.total)} 篇</span>} pad={false}>
          <div className="max-h-[calc(100vh-230px)] overflow-y-auto">
            {index.reports.length ? index.reports.map((item) => {
              const selected = item.key === report?.key;
              const params = new URLSearchParams(sp);
              params.set("key", item.key);
              return (
                <Link key={item.key} to={`?${params}`} className={`block border-b border-line px-4 py-3 last:border-0 ${selected ? "bg-accent-soft" : "hover:bg-bg-sunk"}`}>
                  <div className="text-[11.5px] text-ink-4">{item.key} · 第 {item.revision} 版</div>
                  <div className={`mt-0.5 line-clamp-2 text-[13px] ${selected ? "font-semibold text-accent" : "font-medium text-ink"}`}>{item.title}</div>
                  <div className="mt-1 flex items-center gap-2 text-[11.5px] text-ink-4"><span>{num(item.itemCount)} 条</span><span>{originLabel(item.origin)}</span></div>
                </Link>
              );
            }) : <div className="px-4 py-10 text-center text-[13px] text-ink-4">暂无日报</div>}
          </div>
          <div className="px-3 pb-3"><Pager page={index.page} hasMore={index.page * index.limit < index.total} /></div>
        </Card>

        {!report || !draft ? (
          <Card><div className="py-14 text-center text-[13px] text-ink-4">请先选择一篇日报</div></Card>
        ) : (
          <div className="space-y-4">
            <Card title={`${report.key} 日报`} right={<><Badge tone={report.origin === "manual" ? "accent" : "muted"}>{originLabel(report.origin)}</Badge><Badge>第 {report.revision} 版</Badge><Button size="sm" tone="danger" onClick={() => setDeleteOpen(true)}>删除日报</Button></>}>
              <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-4"><span>生成于 {bj(report.generatedAt, true)}</span><span>更新于 {bj(report.updatedAt, true)}</span>{report.model && <span className="font-mono">{report.model}</span>}</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="主标题"><Input value={draft.lead?.title ?? ""} onChange={(event) => setDraft({ ...draft, lead: { title: event.target.value, leadParagraph: draft.lead?.leadParagraph ?? "" } })} maxLength={120} /></Field>
                <Field label="版本窗口"><Input value={`${report.windowStart} — ${report.windowEnd}`} readOnly className="text-ink-4" /></Field>
              </div>
              <Field label="导语"><Textarea className="mt-2" value={draft.lead?.leadParagraph ?? ""} onChange={(event) => setDraft({ ...draft, lead: { title: draft.lead?.title ?? "", leadParagraph: event.target.value } })} rows={4} maxLength={600} /></Field>
              <div className="mt-4 flex justify-end"><Button tone="primary" onClick={() => setSavingOpen(true)}>保存日报修改</Button></div>
            </Card>

            <Card title="日报栏目与条目" right={<span>{num(draft.sections.reduce((sum, section) => sum + section.items.length, 0))} 条内容</span>} pad={false}>
              <div className="space-y-4 p-4">
                {draft.sections.map((section, sectionIndex) => (
                  <section key={`${section.label}-${sectionIndex}`} className="rounded-panel bg-bg-sunk/60 ring-1 ring-line">
                    <header className="flex items-center justify-between border-b border-line px-3 py-2.5">
                      <div className="font-medium text-ink">{section.label}<span className="ml-2 text-[11.5px] text-ink-4">{num(section.items.length)} 条</span></div>
                      <Button size="sm" onClick={() => { setAddSection(section.label); setArticleQuery(""); setArticleCategory(""); setArticlePage(1); setArticleResults(null); }}>添加精选内容</Button>
                    </header>
                    <div className="divide-y divide-line">
                      {section.items.map((item) => (
                        <div key={item.itemId} className="grid gap-2 p-3 md:grid-cols-[minmax(180px,0.8fr)_minmax(260px,1.2fr)_auto]">
                          <div className="min-w-0">
                            <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="line-clamp-2 text-[13px] font-medium text-accent hover:underline">{item.title}</a>
                            <div className="mt-1 text-[11px] text-ink-4">{item.sourceName} · {item.publishedAt ? bj(item.publishedAt) : "时间未知"}</div>
                          </div>
                          <Textarea aria-label={`${item.title}摘要`} value={item.summary} onChange={(event) => setDraft({ ...draft, sections: draft.sections.map((current, i) => i === sectionIndex ? { ...current, items: current.items.map((entry) => entry.itemId === item.itemId ? { ...entry, summary: event.target.value } : entry) } : current) })} rows={2} maxLength={4000} />
                          <Button size="sm" tone="danger" onClick={() => removeEntry(section.label, item.itemId)}>移除</Button>
                        </div>
                      ))}
                      {!section.items.length && <div className="px-3 py-5 text-center text-[12px] text-ink-4">本栏目暂无内容</div>}
                    </div>
                  </section>
                ))}
                {!draft.sections.length && <div className="py-8 text-center text-[13px] text-ink-4">日报中还没有栏目</div>}
              </div>
            </Card>

            <Card title="快讯" right={<span>{num(draft.flashes.length)} 条</span>} pad={false}>
              {draft.flashes.length ? <div className="divide-y divide-line">{draft.flashes.map((item) => <div key={item.itemId} className="flex items-start gap-3 px-4 py-3"><div className="min-w-0 flex-1"><a href={item.sourceUrl} target="_blank" rel="noreferrer" className="text-[13px] font-medium text-accent hover:underline">{item.title}</a><div className="mt-1 text-[11.5px] text-ink-4">{item.sourceName}</div></div><Button size="sm" tone="danger" onClick={() => setDraft({ ...draft, flashes: draft.flashes.filter((entry) => entry.itemId !== item.itemId) })}>移除</Button></div>)}</div> : <div className="p-5 text-center text-[12px] text-ink-4">暂无快讯</div>}
            </Card>
          </div>
        )}
      </div>

      {addSection && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/30 p-3" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAddSection(null); }}>
          <section role="dialog" aria-modal="true" aria-label="添加精选内容" className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-panel bg-raised p-4 shadow-xl ring-1 ring-line-strong">
            <div className="mb-3 flex items-start justify-between gap-3"><div><h2 className="font-semibold text-ink">添加精选内容</h2><p className="mt-1 text-[12px] text-ink-3">将公开精选内容加入“{addSection}”。保存日报时会写入版本记录。</p></div><Button size="sm" onClick={() => setAddSection(null)}>关闭</Button></div>
            <Form onSubmit={searchArticles} className="mb-3 flex flex-wrap items-center gap-2">
              <Input value={articleQuery} onChange={(event) => setArticleQuery(event.target.value)} placeholder="搜索标题、摘要或信源" className="min-w-[220px] flex-1" />
              <Select value={articleCategory} onChange={(event) => setArticleCategory(event.target.value)} className="!w-auto"><option value="">全部分类</option>{searchCategoryList.map((category) => <option key={category.key} value={category.key}>{category.label}</option>)}</Select>
              <Button type="submit" tone="primary" busy={articleLoading}>搜索</Button>
            </Form>
            <DataTable
              rows={articleResults?.articles ?? []}
              rowKey={(article) => article.itemId}
              empty={articleResults ? "没有匹配的精选内容" : "输入条件后搜索可加入日报的精选内容"}
              columns={[
                { key: "title", label: "内容", render: (article) => <div className="min-w-[240px]"><div className="line-clamp-2 font-medium">{article.title}</div><div className="mt-1 line-clamp-2 text-[11.5px] text-ink-3">{article.summary}</div></div> },
                { key: "source", label: "信源", render: (article) => <span className="whitespace-nowrap text-[12px]">{article.sourceName}</span> },
                { key: "date", label: "时间", render: (article) => <span className="num whitespace-nowrap text-[12px]">{bj(article.publishedAt)}</span> },
                { key: "add", label: "", render: (article) => <Button size="sm" tone="primary" onClick={() => addEntry(article)}>加入</Button> },
              ]}
            />
            {articleResults && <div className="mt-3 flex items-center justify-between text-[12px] text-ink-4"><span>共 {num(articleResults.total)} 条</span><div className="flex gap-2"><Button size="sm" disabled={articlePage <= 1} onClick={() => { const next = articlePage - 1; setArticlePage(next); void loadArticles(next); }}>上一页</Button><span className="py-1">第 {articlePage} / {pages} 页</span><Button size="sm" disabled={articlePage >= pages} onClick={() => { const next = articlePage + 1; setArticlePage(next); void loadArticles(next); }}>下一页</Button></div></div>}
          </section>
        </div>
      )}

      <ReasonDialog open={savingOpen} title={`保存 ${report?.key ?? ""} 日报`} description="保存会增加日报 revision，当前主版本立即更新。" confirmLabel="保存修改" busy={pending === "daily-save"} onClose={() => setSavingOpen(false)} onSubmit={async (reason) => (await run("PUT", `/api/admin/reports/daily/${encodeURIComponent(report!.key)}`, { content: draft, reason }, { label: "daily-save", success: "日报已保存" })) !== null} />
      <ReasonDialog open={deleteOpen} title={`删除 ${report?.key ?? ""} 日报`} description="这会从公开日报列表和归档中移除该日报，并删除它的历史 revision。请确认这是要撤下的日期。" confirmLabel="永久删除日报" danger busy={pending === "daily-delete"} onClose={() => setDeleteOpen(false)} onSubmit={async (reason) => {
        const result = await run("DELETE", `/api/admin/reports/daily/${encodeURIComponent(report!.key)}`, { reason }, { label: "daily-delete", success: "日报已删除" });
        if (!result) return false;
        navigate("/admin/daily");
        return true;
      }} />
      <ReasonDialog open={generateOpen} title="生成今日日报" description="此操作会调用当前报告模型。若今天已有日报，将以新 revision 更新；采集与其他 worker 自动任务不会运行。" confirmLabel="生成日报" busy={pending === "daily-generate"} onClose={() => setGenerateOpen(false)} onSubmit={async (reason) => {
        const result = await run<{ key: string }>("POST", "/api/admin/reports/daily/generate", { reason }, { label: "daily-generate", success: "今日日报已生成" });
        if (!result) return false;
        navigate(`/admin/daily?key=${encodeURIComponent(result.key)}`);
        return true;
      }} />
    </AdminPage>
  );
}
