import { SITE } from "@evsir/industry/site";
import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigation, type ShouldRevalidateFunction } from "react-router";
import type { Route } from "./+types/layout";
import { RingMark } from "../../components/Logo";
import { IconApps, IconBrain, IconClock, IconDoc, IconGrid, IconHistory, IconList, IconMessage, IconShare, IconTrendUp, IconUsers } from "../../components/icons";
import { NavigationProgress } from "../../components/shell/Chrome";
import type { AdminMe } from "../../features/admin/action";
import { Toaster } from "../../features/admin/toast";
import { adminGet } from "../../lib/admin.server";

type Counts = Partial<Record<"feedback" | "sources" | "runs", number>>;
type NavIcon = typeof IconApps;
type NavLocation = { pathname: string; search: string; hash: string };
type MenuItem = {
  to: string;
  label: string;
  icon: NavIcon;
  count?: keyof Counts;
  tone?: "bad" | "accent";
  matches: (url: URL) => boolean;
};
type MenuGroup = { group: string; items: MenuItem[] };

export async function loader({ request }: Route.LoaderArgs) {
  const [me, counts] = await Promise.all([adminGet<AdminMe>(request, "/api/admin/me"), adminGet<Counts>(request, "/api/admin/nav-counts").catch(() => ({}) as Counts)]);
  return { me, counts };
}

// Counts follow every navigation and command; the identity does not change.
export const shouldRevalidate: ShouldRevalidateFunction = () => true;

export const meta: Route.MetaFunction = () => [{ title: `${SITE.name} 后台` }, { name: "robots", content: "noindex, nofollow" }];

export const headers: Route.HeadersFunction = () => ({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" });

const exactPath = (url: URL, path: string) => url.pathname === path;
const sectionPath = (url: URL, path: string) => url.pathname === path || url.pathname.startsWith(`${path}/`);

const NAV: MenuGroup[] = [
  {
    group: "内容与情报",
    items: [
      { to: "/admin/articles", label: "内容管理", icon: IconDoc, matches: (url) => sectionPath(url, "/admin/articles") },
      { to: "/admin/categories", label: "分类管理", icon: IconGrid, matches: (url) => exactPath(url, "/admin/categories") },
      { to: "/admin/tags", label: "标签管理", icon: IconList, matches: (url) => exactPath(url, "/admin/tags") },
      { to: "/admin/daily", label: "日报管理", icon: IconDoc, matches: (url) => exactPath(url, "/admin/daily") },
      { to: "/admin/entities", label: "实体管理", icon: IconUsers, matches: (url) => exactPath(url, "/admin/entities") },
      { to: "/admin/graph-threads", label: "图谱/脉络", icon: IconShare, matches: (url) => sectionPath(url, "/admin/graph-threads") },
      { to: "/admin/trends", label: "趋势管理", icon: IconTrendUp, matches: (url) => exactPath(url, "/admin/trends") },
      { to: "/admin/analyst", label: "分析师查询", icon: IconBrain, matches: (url) => exactPath(url, "/admin/analyst") },
    ],
  },
  {
    group: "运营管理",
    items: [
      { to: "/admin/runs", label: "运行总览", icon: IconClock, matches: (url) => exactPath(url, "/admin/runs") && !url.hash },
      { to: "/admin/members", label: "会员管理", icon: IconUsers, matches: (url) => sectionPath(url, "/admin/members") },
      { to: "/admin/subscriptions", label: "订阅管理", icon: IconDoc, matches: (url) => sectionPath(url, "/admin/subscriptions") },
      { to: "/admin/sources", label: "信源监测", icon: IconApps, count: "sources", tone: "bad", matches: (url) => sectionPath(url, "/admin/sources") },
      { to: "/admin/feedback", label: "提报反馈", icon: IconMessage, count: "feedback", tone: "accent", matches: (url) => exactPath(url, "/admin/feedback") },
      { to: "/admin/runs#queues", label: "任务与回执", icon: IconMessage, count: "runs", tone: "bad", matches: (url) => exactPath(url, "/admin/runs") && (url.hash === "#queues" || url.hash === "#receipts") },
    ],
  },
  {
    group: "系统",
    items: [
      { to: "/admin/models", label: "模型与评测", icon: IconBrain, matches: (url) => sectionPath(url, "/admin/models") },
      { to: "/admin/settings", label: "系统设置", icon: IconList, matches: (url) => exactPath(url, "/admin/settings") },
      { to: "/admin/audit", label: "审计记录", icon: IconHistory, matches: (url) => exactPath(url, "/admin/audit") },
    ],
  },
];

function currentUrl(location: NavLocation) {
  return new URL(`${location.pathname}${location.search}${location.hash}`, "http://admin.local");
}

function NavItem({ item, count, active }: { item: MenuItem; count?: number; active: boolean }) {
  const { to, label, icon: Icon, tone } = item;
  return (
    <Link
      to={to}
      prefetch="intent"
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-control px-3 py-[8px] text-[13px] transition-colors ${active ? "bg-accent-soft font-medium text-ink" : "text-ink-3 hover:bg-bg-sunk hover:text-ink"}`}
    >
      <Icon size={16} className={`shrink-0 ${active ? "text-accent" : "text-ink-4"}`} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {!!count && (
        <span className={`num min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 ${tone === "bad" ? "bg-hot text-white" : "bg-accent-soft text-accent"}`}>{count}</span>
      )}
    </Link>
  );
}

export default function AdminLayout({ loaderData }: Route.ComponentProps) {
  const { me, counts } = loaderData;
  const navigation = useNavigation();
  const location = useLocation();
  const url = currentUrl(location);
  const activeGroup = NAV.find((group) => group.items.some((item) => item.matches(url)))?.group ?? NAV[0]!.group;
  const [mobileGroup, setMobileGroup] = useState(activeGroup);
  useEffect(() => setMobileGroup(activeGroup), [activeGroup]);
  const selectedMobileGroup = NAV.find((group) => group.group === mobileGroup) ?? NAV[0]!;
  return (
    <div className="flex min-h-dvh bg-bg">
      <NavigationProgress active={navigation.state === "loading"} />
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-line bg-sidebar px-3 py-4 lg:flex">
        <a href="/admin/sources" className="mb-6 flex items-center gap-2 px-2">
          <RingMark className="size-6 text-accent" />
          <span className="text-[15px] font-semibold tracking-tight text-ink">{SITE.name} 后台</span>
        </a>
        <nav className="flex-1 space-y-4 overflow-y-auto">
          {NAV.map((g) => (
            <div key={g.group}>
              <div className="mb-1.5 px-3 text-[10px] font-semibold tracking-[0.14em] text-ink-4">{g.group}</div>
              <div className="space-y-0.5">
                {g.items.map((i) => (
                  <NavItem key={i.to} item={i} count={i.count ? counts[i.count] : undefined} active={i.matches(url)} />
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="mt-3 border-t border-line px-2 pt-3 text-[12.5px] text-ink-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">{me.name}</span>
            {me.dev && <span className="rounded bg-amber/15 px-1.5 text-[11px] font-medium text-amber">开发</span>}
          </div>
          <form method="post" action="/api/admin/auth/logout" className="mt-1.5">
            <button type="submit" className="text-ink-4 hover:text-ink-2">退出登录</button>
          </form>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2 px-4 pt-3">
            <RingMark className="size-5 text-accent" />
            <span className="text-[14px] font-semibold text-ink">{SITE.name} 后台</span>
            {me.dev && <span className="rounded bg-amber/15 px-1.5 text-[11px] font-medium text-amber">开发</span>}
          </div>
          <nav aria-label="后台栏目" className="no-scrollbar flex gap-1 overflow-x-auto px-3 pt-2">
            {NAV.map((group) => {
              const active = group.group === mobileGroup;
              const attention = group.items.some((item) => item.count && counts[item.count]);
              return (
                <button key={group.group} type="button" aria-pressed={active} onClick={() => setMobileGroup(group.group)} className={`relative shrink-0 whitespace-nowrap rounded-control px-3 py-1.5 text-[13px] ${active ? "bg-ink text-bg" : "text-ink-3"}`}>
                  {group.group}
                  {attention && <span className={`absolute right-1 top-1 size-1.5 rounded-full ${active ? "bg-bg" : "bg-accent"}`} />}
                </button>
              );
            })}
          </nav>
          <nav aria-label={`${selectedMobileGroup.group}菜单`} className="no-scrollbar flex gap-1 overflow-x-auto px-3 pb-2">
            {selectedMobileGroup.items.map((item) => {
              const active = item.matches(url);
              const n = item.count ? counts[item.count] : 0;
              return (
                <Link key={item.to} to={item.to} aria-current={active ? "page" : undefined} className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[12.5px] ${active ? "bg-accent-soft font-medium text-accent" : "text-ink-3"}`}>
                  {item.label}
                  {!!n && <span className="num ml-1 text-[11px] opacity-70">{n}</span>}
                </Link>
              );
            })}
          </nav>
        </div>
        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}
