import { Link } from "react-router";

const TABS = [
  { id: "graph", to: "/graph", label: "图谱" },
  { id: "threads", to: "/threads", label: "脉络" },
  { id: "entities", to: "/topics", label: "实体" },
] as const;

export function IntelligenceTabs({ active }: { active: (typeof TABS)[number]["id"] }) {
  return (
    <header className="pb-0 pt-5 lg:pt-1">
      <p className="text-[11px] font-semibold tracking-[0.16em] text-accent">行业洞察</p>
      <h1 className="editorial-headline mt-2 text-[28px] leading-tight text-ink sm:text-[32px]">图谱 / 脉络</h1>
      <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-3">围绕已发布精选，切换查看实体关系、新闻脉络与相关主题。</p>
      <nav className="mt-4 inline-flex flex-wrap gap-1 rounded-full bg-bg-sunk p-1 text-[12.5px]" aria-label="图谱、脉络与实体">
        {TABS.map((tab) => (
          <Link
            key={tab.id}
            to={tab.to}
            aria-current={active === tab.id ? "page" : undefined}
            className={`rounded-full px-4 py-2 transition-colors ${active === tab.id ? "bg-surface font-semibold text-accent shadow-sm" : "text-ink-3 hover:text-ink"}`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
