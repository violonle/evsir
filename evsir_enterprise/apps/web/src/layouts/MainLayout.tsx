import { NavLink, Outlet, useLocation } from "react-router";

interface MenuItem { to: string; label: string; icon: string; end?: boolean }
const MENUS: { group: string; items: MenuItem[] }[] = [
  {
    group: "总览",
    items: [{ to: "/", label: "工作台", icon: "◈", end: true }],
  },
  {
    group: "情报",
    items: [
      { to: "/intel", label: "情报中心", icon: "◉" },
      { to: "/weekly", label: "周报", icon: "▤" },
      { to: "/graph", label: "图谱 / 脉络", icon: "⬡" },
      { to: "/trends", label: "趋势分析", icon: "📈" },
    ],
  },
  {
    group: "研究",
    items: [
      { to: "/financials", label: "财报分析", icon: "💹" },
      { to: "/experts", label: "专家解读", icon: "🎙" },
      { to: "/analyst", label: "AI 分析师", icon: "✦" },
    ],
  },
  {
    group: "企业",
    items: [
      { to: "/data", label: "数据服务", icon: "🔌" },
      { to: "/org", label: "组织管理", icon: "🏢" },
      { to: "/billing", label: "账单订阅", icon: "🧾" },
    ],
  },
];

const TITLES: Record<string, string> = {
  "/": "工作台",
  "/intel": "情报中心",
  "/weekly": "周报",
  "/graph": "图谱 / 脉络",
  "/trends": "趋势分析",
  "/financials": "财报分析",
  "/experts": "专家解读",
  "/analyst": "AI 分析师",
  "/data": "数据服务",
  "/org": "组织管理",
  "/billing": "账单订阅",
};

export default function MainLayout() {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-screen">
      <aside className="w-60 shrink-0 bg-ink-900 text-white flex flex-col fixed inset-y-0">
        <div className="px-5 py-5 border-b border-white/10">
          <div className="text-lg font-bold tracking-wide">
            EVSir <span className="text-brand-500">Enterprise</span>
          </div>
          <div className="text-xs text-slate-400 mt-1">企业情报平台 · 钻石版</div>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {MENUS.map((g) => (
            <div key={g.group}>
              <div className="px-3 mb-2 text-[11px] uppercase tracking-widest text-slate-500">{g.group}</div>
              <div className="space-y-1">
                {g.items.map((it) => (
                  <NavLink key={it.to} to={it.to} end={it.end} className="navlink">
                    <span className="w-5 text-center">{it.icon}</span>
                    {it.label}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="p-4 border-t border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center font-bold">
              演
            </div>
            <div className="text-sm">
              <div className="font-medium">演示企业</div>
              <div className="text-xs text-slate-400">5 席位 · 钻石</div>
            </div>
          </div>
        </div>
      </aside>
      <div className="flex-1 ml-60 flex flex-col min-h-screen">
        <header className="sticky top-0 z-10 bg-white/85 backdrop-blur border-b border-slate-200 px-8 py-4 flex items-center justify-between">
          <h1 className="text-xl font-bold">{TITLES[pathname] ?? "工作台"}</h1>
          <div className="flex items-center gap-3">
            <input
              placeholder="搜索情报、公司、专家…"
              className="w-64 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm outline-none focus:border-brand-500"
            />
            <button className="rounded-full bg-ink-900 text-white text-sm px-4 py-2 hover:bg-ink-700">
              + 新建解读
            </button>
          </div>
        </header>
        <main className="flex-1 p-8 max-w-[1400px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
