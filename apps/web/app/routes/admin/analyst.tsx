import { SITE } from "@evsir/industry/site";
import { Form, Link, useSearchParams } from "react-router";
import type { Route } from "./+types/analyst";
import { adminGet } from "../../lib/admin.server";
import { bj, num } from "../../features/admin/format";
import { AdminPage, Badge, DataTable, Input, Json, Pager, Stat } from "../../features/admin/ui";

interface AnalystQuery {
  id: number;
  readerId: number;
  email: string;
  displayName: string | null;
  plan: "free" | "premium";
  query: string;
  answer: string;
  citations: unknown;
  citationCount: number;
  createdAt: string;
}
interface AnalystQueriesData { page: number; limit: number; total: number; queries: AnalystQuery[] }

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  return adminGet<AnalystQueriesData>(request, `/api/admin/analyst-queries${url.search}`);
}

export const meta: Route.MetaFunction = () => [{ title: `分析师查询 · ${SITE.name} 后台` }];

export default function AnalystAdmin({ loaderData }: Route.ComponentProps) {
  const [sp] = useSearchParams();
  const data = loaderData;
  return (
    <AdminPage
      title="分析师查询"
      subtitle="审阅读者 AI 分析师的问题、回答和引用。此页只读，不会触发模型调用。"
      actions={(
        <>
          <Link to="/admin/models" className="inline-flex h-9 items-center border border-line px-3 text-[12.5px] text-ink-2 hover:border-line-strong">模型配置</Link>
          <Link to="/admin/subscriptions" className="inline-flex h-9 items-center border border-line px-3 text-[12.5px] text-ink-2 hover:border-line-strong">会员权限</Link>
        </>
      )}
    >
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="分析记录" value={num(data.total)} />
        <Stat label="当前页" value={num(data.queries.length)} hint={`第 ${data.page} 页`} />
        <Stat label="平均引用" value={data.queries.length ? num(Math.round(data.queries.reduce((sum, row) => sum + row.citationCount, 0) / data.queries.length)) : "0"} />
      </div>
      <section className="rounded-panel bg-surface p-3 ring-1 ring-line">
        <Form method="get" className="flex flex-wrap items-center gap-2">
          <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder="搜索问题、回答或邮箱" aria-label="搜索 AI 分析" className="max-w-xl" />
          <button type="submit" className="h-9 rounded-control bg-ink px-3.5 text-[13px] font-medium text-bg">搜索</button>
          <span className="ml-auto text-[12px] text-ink-4">共 {num(data.total)} 条</span>
        </Form>
      </section>
      <div className="mt-4 rounded-panel bg-surface ring-1 ring-line">
        <DataTable
          rows={data.queries}
          rowKey={(row) => row.id}
          empty="暂无 AI 分析记录"
          columns={[
            { key: "reader", label: "读者", render: (row) => <div className="min-w-[190px]"><div className="font-medium">{row.displayName || "未设置名称"}</div><div className="text-[12px] text-ink-3">{row.email}</div><Badge tone={row.plan === "premium" ? "accent" : "muted"}>{row.plan === "premium" ? "高级会员" : "免费"}</Badge></div> },
            { key: "question", label: "问题", render: (row) => <div className="min-w-[220px] max-w-[360px] whitespace-pre-wrap">{row.query}</div> },
            { key: "answer", label: "回答", render: (row) => <details className="min-w-[240px] max-w-[520px]"><summary className="cursor-pointer text-ink-2">{row.answer.slice(0, 220)}{row.answer.length > 220 ? "…" : ""}</summary><div className="mt-2 max-h-[420px] overflow-auto whitespace-pre-wrap rounded-control bg-bg-sunk p-3 text-[12.5px] leading-6">{row.answer}</div><div className="mt-2"><Json value={row.citations} label={`引用明细 · ${row.citationCount} 条`} /></div></details> },
            { key: "citations", label: "引用", align: "right", render: (row) => num(row.citationCount) },
            { key: "created", label: "提问时间", render: (row) => <span className="num whitespace-nowrap text-[12px]">{bj(row.createdAt, true)}</span> },
          ]}
        />
      </div>
      <Pager page={data.page} hasMore={data.page * data.limit < data.total} />
    </AdminPage>
  );
}
