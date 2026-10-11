import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { api, type ApiCustomPlan, type ApiMeUser } from "../lib/api";

interface MenuItem { to: string; label: string; end?: boolean; adminOnly?: boolean }
const MENUS: { group: string; items: MenuItem[] }[] = [
  {
    group: "总览",
    items: [{ to: "/", label: "工作台", end: true }],
  },
  {
    group: "情报",
    items: [
      { to: "/intel", label: "情报中心" },
      { to: "/reports", label: "报告中心" },
      { to: "/graph", label: "图谱 / 脉络" },
      { to: "/trends", label: "趋势 / 信号" },
    ],
  },
  {
    group: "研究",
    items: [
      { to: "/financials", label: "财报中心" },
      { to: "/column", label: "专家专栏" },
      { to: "/analyst", label: "AI 分析师" },
    ],
  },
  {
    group: "企业",
    items: [
      { to: "/data", label: "数据服务" },
      { to: "/org", label: "组织管理", adminOnly: true },
      { to: "/billing", label: "账单订阅" },
      { to: "/profile", label: "资料管理" },
    ],
  },
];

const TITLES: Record<string, string> = {
  "/": "工作台",
  "/intel": "情报中心",
  "/reports": "报告中心",
  "/graph": "图谱 / 脉络",
  "/trends": "趋势 / 信号",
  "/financials": "财报中心",
  "/column": "专家专栏",
  "/analyst": "AI 分析师",
  "/data": "数据服务",
  "/org": "组织管理",
  "/billing": "账单订阅",
  "/profile": "资料管理",
};

export default function MainLayout() {
  const { pathname } = useLocation();
  const [plans, setPlans] = useState<ApiCustomPlan[]>([]);
  const [me, setMe] = useState<ApiMeUser | null>(null);

  useEffect(() => {
    const load = () => api.customPlans().then((d) => { if (d) setPlans(d); });
    const loadMe = () => api.me().then((d) => setMe(d?.user ?? null));
    load();
    loadMe();
    window.addEventListener("custom-plans-changed", load);
    window.addEventListener("auth-changed", loadMe);
    return () => {
      window.removeEventListener("custom-plans-changed", load);
      window.removeEventListener("auth-changed", loadMe);
    };
  }, []);

  const planTitle = plans.find((p) => pathname === `/plan/${p.id}`)?.title;
  const pageTitle = planTitle ?? TITLES[pathname] ?? (pathname.startsWith("/graph/") ? "实体详情" : "工作台");
  const isAdmin = me?.org && (me.org.role === "owner" || me.org.role === "admin");
  return (
    <div className="flex min-h-screen">
      <aside className="w-56 shrink-0 bg-surface border-r border-line flex flex-col fixed inset-y-0 z-20">
        <div className="px-5 pt-6 pb-4">
          <div className="editorial-headline text-[22px] text-ink">
            EVSir <span className="text-accent">Enterprise</span>
          </div>
          <div className="text-[11px] text-ink-4 mt-1 tracking-wide">企业情报平台</div>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
          {/* 定制方案：动态菜单，位于情报中心上方 */}
          {plans.length > 0 && (
            <div>
              <div className="px-3 mb-1.5 text-[10.5px] uppercase tracking-[0.12em] text-ink-4">我的定制</div>
              <div className="space-y-0.5">
                {plans.map((p) => (
                  <NavLink key={p.id} to={`/plan/${p.id}`} className="sidenav-link">
                    <span className="text-accent">✦</span>
                    <span className="truncate">{p.title}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          )}
          {MENUS.map((g) => (
            <div key={g.group}>
              <div className="px-3 mb-1.5 text-[10.5px] uppercase tracking-[0.12em] text-ink-4">{g.group}</div>
              <div className="space-y-0.5">
                {g.items
                  .filter((it) => !it.adminOnly || isAdmin)
                  .map((it) => (
                    <NavLink key={it.to} to={it.to} end={it.end} className="sidenav-link">
                      {it.label}
                    </NavLink>
                  ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="p-4 border-t border-line-soft">
          {me ? (
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-accent text-white flex items-center justify-center text-[15px] font-semibold">
                {(me.displayName || me.email)[0].toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium text-ink truncate">{me.displayName || me.email}</div>
                {me.org && <div className="text-[11px] text-ink-4 truncate">{me.org.name}</div>}
                <button
                  onClick={() => api.logout().then(() => { setMe(null); window.location.href = "/login"; })}
                  className="text-[11px] text-ink-4 hover:text-hot"
                >
                  退出登录
                </button>
              </div>
            </div>
          ) : (
            <a href="/login" className="btn-primary w-full !py-2 !text-[13px] text-center block">
              登录 / 注册
            </a>
          )}
        </div>
      </aside>
      <div className="flex-1 ml-56 flex flex-col min-h-screen min-w-0">
        <header className="sticky top-0 z-10 bg-bg/90 backdrop-blur border-b border-line px-8 py-3.5 flex items-center justify-between">
          <h1 className="editorial-headline text-[21px] text-ink">{pageTitle}</h1>
          <div className="flex items-center gap-3">
            <input
              placeholder="搜索情报、公司、专家…"
              className="field !w-64 !rounded-full !bg-surface"
            />
            <span className="badge bg-accent-soft text-accent-ink">钻石</span>
          </div>
        </header>
        <main className="flex-1 px-8 py-6 max-w-[1240px] w-full mx-auto">
          <Outlet />
        </main>
        <footer className="px-8 py-5 border-t border-line-soft text-[11.5px] text-ink-4 flex justify-between max-w-[1240px] w-full mx-auto">
          <span>EVSir Enterprise · 企业情报平台</span>
          <span>数据更新于 10 分钟前</span>
        </footer>
      </div>
    </div>
  );
}
