import { SITE } from "@evsir/industry/site";
import { useState } from "react";
import { Form, Link, useSearchParams } from "react-router";
import type { Route } from "./+types/members";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, num } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Field, Input, Pager, ReasonDialog, Select, Stat } from "../../features/admin/ui";

type View = "members" | "subscriptions";
interface Member {
  id: number;
  email: string;
  displayName: string | null;
  city: string | null;
  industry: string | null;
  position: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  plan: "free" | "premium";
  bookmarks: number;
  watchlists: number;
  manualGrantId: number | null;
  manualExpiresAt: string | null;
  subscriptionStatus: string | null;
  subscriptionPeriodEnd: string | null;
  paddleActive: boolean;
  activeSubscriptionStatus: string | null;
  activeSubscriptionPeriodEnd: string | null;
}
interface MembersData { page: number; limit: number; total: number; free: number; premium: number; members: Member[] }
interface Subscription {
  id: number;
  readerId: number;
  email: string;
  displayName: string | null;
  plan: string;
  provider: string;
  providerSubscriptionId: string;
  providerPriceId: string;
  billingInterval: string;
  status: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
  createdAt: string;
}
interface SubscriptionsData { page: number; limit: number; total: number; subscriptions: Subscription[] }
export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const view = url.searchParams.get("view");
  if (view === "subscriptions") return { view, data: await adminGet<SubscriptionsData>(request, `/api/admin/member-subscriptions${url.search}`) };
  return { view: "members" as const, data: await adminGet<MembersData>(request, `/api/admin/members${url.search}`) };
}

export const meta: Route.MetaFunction = () => [{ title: `会员管理 · ${SITE.name} 后台` }];

const PLAN_LABEL: Record<Member["plan"], string> = { free: "免费", premium: "高级会员" };
const STATUS_LABEL: Record<string, string> = {
  active: "有效",
  trialing: "试用中",
  past_due: "逾期",
  paused: "暂停",
  canceled: "已取消",
  unpaid: "未支付",
  incomplete: "未完成",
};

function AdminTabs({ view }: { view: View }) {
  const items: Array<{ value: View; label: string }> = [
    { value: "members", label: "会员账户" },
    { value: "subscriptions", label: "订阅记录" },
  ];
  return (
    <nav aria-label="会员管理" className="mb-5 flex gap-5 border-b border-line">
      {items.map((item) => (
        <Link key={item.value} to={item.value === "members" ? "/admin/members" : `/admin/members?view=${item.value}`} className={`-mb-px border-b-2 px-0.5 pb-2 text-[13px] transition-colors ${view === item.value ? "border-accent font-medium text-ink" : "border-transparent text-ink-3 hover:text-ink"}`}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

function MembersView({ data }: { data: MembersData }) {
  const [sp] = useSearchParams();
  const [granting, setGranting] = useState<Member | null>(null);
  const [revoking, setRevoking] = useState<Member | null>(null);
  const [expiresAt, setExpiresAt] = useState("");
  const { run, pending } = useAdminAction();
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="会员账户" value={num(data.total)} />
        <Stat label="免费" value={num(data.free)} />
        <Stat label="高级会员" value={num(data.premium)} />
      </div>
      <Card pad={false}>
        <Form method="get" className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder="邮箱或显示名称" aria-label="搜索会员" className="max-w-md" />
          <Select name="plan" defaultValue={sp.get("plan") ?? ""} aria-label="会员等级" className="!w-auto">
            <option value="">全部等级</option><option value="free">免费</option><option value="premium">高级会员</option>
          </Select>
          <Button type="submit" tone="primary">筛选</Button>
          <span className="ml-auto text-[12px] text-ink-4">共 {num(data.total)} 位 · 第 {data.page} 页</span>
        </Form>
        <DataTable
          rows={data.members}
          rowKey={(member) => member.id}
          empty="还没有读者账户"
          columns={[
            { key: "member", label: "会员", render: (member) => <div className="min-w-[220px]"><div className="font-medium text-ink">{member.displayName || "未设置显示名称"}</div><div className="text-[12px] text-ink-3">{member.email}</div><div className="mt-0.5 font-mono text-[10.5px] text-ink-4">#{member.id}</div></div> },
            { key: "plan", label: "等级", render: (member) => <div className="space-y-1"><Badge tone={member.plan === "premium" ? "accent" : "muted"}>{PLAN_LABEL[member.plan]}</Badge>{member.manualGrantId && <div className="text-[11px] text-ink-4">后台授予{member.manualExpiresAt ? ` · 至 ${bj(member.manualExpiresAt)}` : " · 长期"}</div>}{member.paddleActive && <div className="text-[11px] text-ink-4">Paddle：{STATUS_LABEL[member.activeSubscriptionStatus ?? "active"] ?? member.activeSubscriptionStatus}{member.activeSubscriptionPeriodEnd ? ` · 至 ${bj(member.activeSubscriptionPeriodEnd)}` : ""}</div>}</div> },
            { key: "activity", label: "账户内容", render: (member) => <span className="whitespace-nowrap text-[12px]">收藏 {num(member.bookmarks)} · 观察 {num(member.watchlists)}</span> },
            { key: "joined", label: "注册时间", render: (member) => <span className="num whitespace-nowrap text-[12px]">{bj(member.createdAt)}</span> },
            { key: "login", label: "最近登录", render: (member) => <span className="num whitespace-nowrap text-[12px]">{member.lastLoginAt ? bj(member.lastLoginAt) : "—"}</span> },
            { key: "actions", label: "操作", render: (member) => <div className="flex gap-1">{member.manualGrantId ? <Button size="sm" tone="danger" onClick={() => setRevoking(member)}>撤销手动会员</Button> : member.plan === "free" ? <Button size="sm" onClick={() => { setExpiresAt(""); setGranting(member); }}>授予高级会员</Button> : <span className="text-[11px] text-ink-4">支付订阅生效</span>}</div> },
          ]}
        />
      </Card>
      <Pager page={data.page} hasMore={data.page * data.limit < data.total} />
      <ReasonDialog open={!!granting} title={`授予高级会员 · ${granting?.email ?? ""}`} description="可设定到期日；留空表示长期手动权益，不会创建或收取 Paddle 订单。" confirmLabel="授予会员" busy={pending === "member-grant"} onClose={() => setGranting(null)} onSubmit={async (reason) => (await run("POST", `/api/admin/members/${granting!.id}/grant`, { reason, expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59.999Z`).toISOString() : null }, { label: "member-grant", success: "高级会员已授予" })) !== null}>
        <Field label="权益到期日（选填）"><Input type="date" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></Field>
      </ReasonDialog>
      <ReasonDialog open={!!revoking} title={`撤销手动会员 · ${revoking?.email ?? ""}`} description="只撤销后台手动授予的权益。若 Paddle 订阅仍有效，该账户仍会保留高级会员权限。" confirmLabel="撤销权益" danger busy={pending === "member-revoke"} onClose={() => setRevoking(null)} onSubmit={async (reason) => (await run("POST", `/api/admin/members/${revoking!.id}/revoke`, { reason }, { label: "member-revoke", success: "手动会员权益已撤销" })) !== null} />
    </>
  );
}

function SubscriptionsView({ data }: { data: SubscriptionsData }) {
  const [sp] = useSearchParams();
  return (
    <>
      <Card title="订阅记录" right={<span>共 {num(data.total)} 条 · 第 {data.page} 页</span>} pad={false}>
        <Form method="get" className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <input type="hidden" name="view" value="subscriptions" />
          <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder="邮箱或显示名称" aria-label="搜索订阅" className="max-w-md" />
          <Select name="status" defaultValue={sp.get("status") ?? ""} aria-label="订阅状态" className="!w-auto">
            <option value="">全部状态</option>{Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <Button type="submit">筛选</Button>
        </Form>
        <DataTable
          rows={data.subscriptions}
          rowKey={(item) => item.id}
          empty="还没有 Paddle 订阅记录"
          columns={[
            { key: "member", label: "会员", render: (item) => <div><div className="font-medium text-ink">{item.displayName || "未设置显示名称"}</div><div className="text-[12px] text-ink-3">{item.email}</div></div> },
            { key: "plan", label: "方案", render: (item) => <Badge tone="accent">{item.plan === "premium" ? "高级会员" : item.plan}</Badge> },
            { key: "interval", label: "周期", render: (item) => item.billingInterval === "year" ? "年付" : "月付" },
            { key: "status", label: "状态", render: (item) => <Badge tone={item.status === "active" || item.status === "trialing" ? "ok" : item.status === "past_due" ? "warn" : "muted"}>{STATUS_LABEL[item.status] ?? item.status}</Badge> },
            { key: "period", label: "订阅周期", render: (item) => <div className="whitespace-nowrap text-[12px]"><div>{item.currentPeriodStart ? bj(item.currentPeriodStart) : "—"}</div><div className="text-ink-4">至 {item.currentPeriodEnd ? bj(item.currentPeriodEnd) : "—"}</div></div> },
            { key: "external", label: "Paddle 订阅编号", render: (item) => <span className="font-mono text-[10.5px] text-ink-4">{item.providerSubscriptionId}</span> },
          ]}
        />
      </Card>
      <Pager page={data.page} hasMore={data.page * data.limit < data.total} />
    </>
  );
}

export default function MembersAdmin({ loaderData }: Route.ComponentProps) {
  const view: View = loaderData.view === "subscriptions" ? "subscriptions" : "members";
  return (
    <AdminPage title="会员管理" subtitle="管理读者账户、会员权益授予与 Paddle 订阅记录。会员账号与管理员登录身份分离。">
      <AdminTabs view={view} />
      {view === "members" && <MembersView data={loaderData.data as MembersData} />}
      {view === "subscriptions" && <SubscriptionsView data={loaderData.data as SubscriptionsData} />}
    </AdminPage>
  );
}
