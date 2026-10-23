import { SITE } from "@evsir/industry/site";
import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigation, type ShouldRevalidateFunction } from "react-router";
import type { Route } from "./+types/layout";
import { RingMark } from "../../components/Logo";
import {
  LayoutDashboard,
  FileText,
  Grid,
  Tags,
  Calendar,
  Users,
  Network,
  TrendingUp,
  Brain,
  Activity,
  UserCheck,
  CreditCard,
  Radio,
  MessageSquare,
  Cpu,
  Sliders,
  History,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  ExternalLink,
  ChevronRight,
  LogOut,
  Command,
  type LucideIcon,
} from "lucide-react";
import { NavigationProgress } from "../../components/shell/Chrome";
import type { AdminMe } from "../../features/admin/action";
import { CommandPalette } from "../../features/admin/CommandPalette";
import { Toaster } from "../../features/admin/toast";
import { adminGet } from "../../lib/admin.server";
import { cn } from "../../lib/utils";

type Counts = Partial<Record<"feedback" | "sources" | "runs", number>>;
type NavLocation = { pathname: string; search: string; hash: string };
type MenuItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  count?: keyof Counts;
  tone?: "bad" | "accent";
  matches: (url: URL) => boolean;
};
type MenuGroup = { group: string; items: MenuItem[] };

export async function loader({ request }: Route.LoaderArgs) {
  const [me, counts] = await Promise.all([
    adminGet<AdminMe>(request, "/api/admin/me"),
    adminGet<Counts>(request, "/api/admin/nav-counts").catch(() => ({}) as Counts),
  ]);
  return { me, counts };
}

export const shouldRevalidate: ShouldRevalidateFunction = () => true;

export const meta: Route.MetaFunction = () => [
  { title: `${SITE.name} 后台` },
  { name: "robots", content: "noindex, nofollow" },
];

export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
});

const exactPath = (url: URL, path: string) => url.pathname === path;
const sectionPath = (url: URL, path: string) => url.pathname === path || url.pathname.startsWith(`${path}/`);

const NAV: MenuGroup[] = [
  {
    group: "概览",
    items: [
      { to: "/admin", label: "控制台大盘", icon: LayoutDashboard, matches: (url) => exactPath(url, "/admin") },
    ],
  },
  {
    group: "内容与情报",
    items: [
      { to: "/admin/articles", label: "内容管理", icon: FileText, matches: (url) => sectionPath(url, "/admin/articles") },
      { to: "/admin/categories", label: "分类管理", icon: Grid, matches: (url) => exactPath(url, "/admin/categories") },
      { to: "/admin/tags", label: "标签管理", icon: Tags, matches: (url) => exactPath(url, "/admin/tags") },
      { to: "/admin/daily", label: "日报管理", icon: Calendar, matches: (url) => exactPath(url, "/admin/daily") },
      { to: "/admin/entities", label: "实体管理", icon: Users, matches: (url) => exactPath(url, "/admin/entities") },
      { to: "/admin/graph-threads", label: "图谱/脉络", icon: Network, matches: (url) => sectionPath(url, "/admin/graph-threads") },
      { to: "/admin/trends", label: "趋势管理", icon: TrendingUp, matches: (url) => exactPath(url, "/admin/trends") },
      { to: "/admin/analyst", label: "分析师查询", icon: Brain, matches: (url) => exactPath(url, "/admin/analyst") },
    ],
  },
  {
    group: "运营管理",
    items: [
      { to: "/admin/runs", label: "运行总览", icon: Activity, matches: (url) => exactPath(url, "/admin/runs") && !url.hash },
      { to: "/admin/members", label: "会员管理", icon: UserCheck, matches: (url) => sectionPath(url, "/admin/members") },
      { to: "/admin/subscriptions", label: "订阅管理", icon: CreditCard, matches: (url) => sectionPath(url, "/admin/subscriptions") },
      { to: "/admin/sources", label: "信源监测", icon: Radio, count: "sources", tone: "bad", matches: (url) => sectionPath(url, "/admin/sources") },
      { to: "/admin/feedback", label: "提报反馈", icon: MessageSquare, count: "feedback", tone: "accent", matches: (url) => exactPath(url, "/admin/feedback") },
    ],
  },
  {
    group: "系统配置",
    items: [
      { to: "/admin/models", label: "模型与评测", icon: Cpu, matches: (url) => sectionPath(url, "/admin/models") },
      { to: "/admin/settings", label: "系统设置", icon: Sliders, matches: (url) => exactPath(url, "/admin/settings") },
      { to: "/admin/audit", label: "审计记录", icon: History, matches: (url) => exactPath(url, "/admin/audit") },
    ],
  },
];

function currentUrl(location: NavLocation) {
  return new URL(`${location.pathname}${location.search}${location.hash}`, "http://admin.local");
}

function findCurrentItem(url: URL): { group: string; item: MenuItem } | null {
  for (const group of NAV) {
    for (const item of group.items) {
      if (item.matches(url)) return { group: group.group, item };
    }
  }
  return null;
}

export default function AdminLayout({ loaderData }: Route.ComponentProps) {
  const { me, counts } = loaderData;
  const navigation = useNavigation();
  const location = useLocation();
  const url = currentUrl(location);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("evsir_admin_sidebar_collapsed");
      if (saved !== null) setCollapsed(saved === "true");
    } catch {}
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("evsir_admin_sidebar_collapsed", String(next));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search, location.hash]);

  const currentMatch = findCurrentItem(url);

  return (
    <div className="admin-scope flex min-h-svh w-full bg-background text-foreground antialiased font-sans selection:bg-primary selection:text-primary-foreground">
      <NavigationProgress active={navigation.state === "loading"} />
      <Toaster />
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />

      {/* 桌面端 Shadcn Admin 侧边栏 (1:1 像素级还原 satnaing/shadcn-admin) */}
      <aside
        className={cn(
          "sticky top-0 hidden h-svh shrink-0 flex-col border-r border-border bg-sidebar transition-all duration-300 ease-in-out lg:flex",
          collapsed ? "w-16 px-2" : "w-64 px-3",
          "py-3"
        )}
      >
        {/* 顶部团队/系统 Logo 区域 (Shadcn TeamSwitcher 样式) */}
        <div className={cn("mb-2 flex items-center h-12", collapsed ? "justify-center" : "justify-between px-2")}>
          <Link to="/admin" className="flex items-center gap-2.5 min-w-0" title={`${SITE.name} 后台`}>
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <Command className="size-4" />
            </div>
            {!collapsed && (
              <div className="grid flex-1 text-left text-sm leading-tight min-w-0">
                <span className="truncate font-semibold tracking-tight text-foreground">
                  {SITE.name}
                </span>
                <span className="truncate text-xs text-muted-foreground font-mono">
                  Enterprise Admin
                </span>
              </div>
            )}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={toggleCollapsed}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer"
              title="收起侧边栏"
            >
              <PanelLeftClose className="size-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="mb-2 flex justify-center">
            <button
              type="button"
              onClick={toggleCollapsed}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer"
              title="展开侧边栏"
            >
              <PanelLeftOpen className="size-4" />
            </button>
          </div>
        )}

        {/* 导航菜单列表 (Shadcn NavGroup 样式) */}
        <nav className="flex-1 space-y-4 overflow-y-auto no-scrollbar py-2">
          {NAV.map((g) => (
            <div key={g.group} className="space-y-0.5">
              {!collapsed && (
                <div className="px-2.5 py-1 text-xs font-semibold tracking-wider text-muted-foreground/75 uppercase">
                  {g.group}
                </div>
              )}
              <div className="space-y-0.5">
                {g.items.map((item) => {
                  const active = item.matches(url);
                  const Icon = item.icon;
                  const count = item.count ? counts[item.count] : undefined;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      prefetch="intent"
                      title={collapsed ? `${item.label} (${g.group})` : undefined}
                      className={cn(
                        "group relative flex items-center gap-3 rounded-md text-sm font-medium transition-all duration-150 select-none",
                        collapsed ? "justify-center h-9 px-0" : "h-9.5 px-3",
                        active
                          ? "bg-accent text-accent-foreground font-semibold shadow-2xs"
                          : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                      )}
                    >
                      <Icon
                        className={cn(
                          "size-4.5 shrink-0 transition-colors",
                          active ? "text-accent-foreground" : "text-muted-foreground group-hover:text-foreground"
                        )}
                      />
                      {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                      {!!count && !collapsed && (
                        <span
                          className={cn(
                            "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold shadow-xs",
                            item.tone === "bad" ? "bg-destructive text-destructive-foreground" : "bg-primary/10 text-primary"
                          )}
                        >
                          {count}
                        </span>
                      )}
                      {!!count && collapsed && (
                        <span
                          className={cn(
                            "absolute right-1 top-1 size-2 rounded-full",
                            item.tone === "bad" ? "bg-destructive ring-2 ring-background" : "bg-primary"
                          )}
                        />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* 底部管理员身份栏 (Shadcn NavUser 样式) */}
        <div className={cn("mt-auto border-t border-border pt-2", collapsed ? "flex flex-col items-center" : "px-1")}>
          {!collapsed ? (
            <div className="flex items-center justify-between gap-2 rounded-lg p-2 hover:bg-accent/50 transition-colors">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="size-8.5 shrink-0 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shadow-xs">
                  {me.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="grid flex-1 text-left leading-tight min-w-0">
                  <span className="truncate text-sm font-semibold text-foreground">{me.name}</span>
                  <span className="truncate text-xs text-muted-foreground mt-0.5">admin@evsir.vip</span>
                </div>
              </div>
              <form method="post" action="/api/admin/auth/logout">
                <button
                  type="submit"
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-background hover:text-destructive transition-colors cursor-pointer"
                  title="退出登录"
                >
                  <LogOut className="size-4" />
                </button>
              </form>
            </div>
          ) : (
            <form method="post" action="/api/admin/auth/logout" title={`当前登录：${me.name} (点击退出)`}>
              <button
                type="submit"
                className="size-8.5 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shadow-xs hover:ring-2 hover:ring-destructive/50 transition-all cursor-pointer"
              >
                {me.name.slice(0, 1).toUpperCase()}
              </button>
            </form>
          )}
        </div>
      </aside>

      {/* 移动端侧边抽屉 (Mobile Sheet) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-background/80 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative flex w-72 flex-col bg-sidebar border-r border-border p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <Link to="/admin" className="flex items-center gap-2.5">
                <div className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Command className="size-4" />
                </div>
                <span className="text-sm font-semibold tracking-tight text-foreground">{SITE.name} 后台</span>
              </Link>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-4 overflow-y-auto no-scrollbar py-1">
              {NAV.map((g) => (
                <div key={g.group} className="space-y-1">
                  <div className="px-2.5 py-1 text-xs font-semibold tracking-wider text-muted-foreground/75 uppercase">
                    {g.group}
                  </div>
                  <div className="space-y-0.5">
                    {g.items.map((item) => {
                      const active = item.matches(url);
                      const Icon = item.icon;
                      const count = item.count ? counts[item.count] : undefined;
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setMobileOpen(false)}
                          className={cn(
                            "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                            active
                              ? "bg-accent text-accent-foreground font-semibold"
                              : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                          )}
                        >
                          <Icon className="size-4.5 shrink-0" />
                          <span className="flex-1 truncate">{item.label}</span>
                          {!!count && (
                            <span className="rounded-full bg-destructive px-1.5 text-xs font-bold text-destructive-foreground">
                              {count}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
            <div className="mt-3 border-t border-border pt-3 flex items-center justify-between text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{me.name}</span>
              <form method="post" action="/api/admin/auth/logout">
                <button type="submit" className="text-muted-foreground hover:text-destructive cursor-pointer flex items-center gap-1.5 text-xs">
                  <LogOut className="size-4" /> 退出
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* 主体内容与顶栏 Header (Shadcn Header 结构) */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground lg:hidden cursor-pointer"
              title="打开导航菜单"
            >
              <Menu className="size-5" />
            </button>

            {/* 面包屑导航 Breadcrumbs (Shadcn 1:1 风格) */}
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Link to="/admin" className="hover:text-foreground transition-colors font-medium">后台概览</Link>
              {currentMatch && (
                <>
                  <ChevronRight className="size-4 text-muted-foreground/60" />
                  <span className="hidden sm:inline">{currentMatch.group}</span>
                  <ChevronRight className="size-4 text-muted-foreground/60 hidden sm:inline" />
                  <span className="font-semibold text-foreground">{currentMatch.item.label}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* ⌘+K 全局搜索 (Shadcn Search Input 样式) */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="group flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-all sm:w-64 justify-between cursor-pointer shadow-2xs"
            >
              <span className="flex items-center gap-2">
                <Search className="size-4 text-muted-foreground group-hover:text-foreground" />
                <span className="hidden sm:inline">快速直达模块 (⌘K)...</span>
                <span className="sm:hidden">搜索</span>
              </span>
              <kbd className="hidden sm:inline-flex h-5 items-center gap-0.5 rounded border border-border bg-muted px-1.5 font-mono text-[11px] font-medium text-muted-foreground">
                ⌘K
              </kbd>
            </button>

            {/* 前台预览按钮 */}
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors shadow-2xs"
              title="在新标签页预览前台网站"
            >
              <span>前台主站</span>
              <ExternalLink className="size-4 text-muted-foreground" />
            </a>
          </div>
        </header>

        {/* 页面内容主体 */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
