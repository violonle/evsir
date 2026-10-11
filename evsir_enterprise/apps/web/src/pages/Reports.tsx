import { useState } from "react";
import { CURRENT_REPORT, REPORT_INDEX } from "../data/mock";

/* 报告中心：与 C 端一致的布局交互
   左：归档栏（日报/周报/月报 pill 切换 + 往期分组）；右：报纸结构的正文 */

const KINDS = [
  { key: "daily", label: "日报" },
  { key: "weekly", label: "周报" },
  { key: "monthly", label: "月报" },
] as const;

function PillTabs({ active, onChange }: { active: string; onChange: (k: string) => void }) {
  return (
    <div className="flex rounded-full border border-line bg-bg-sunk p-1">
      {KINDS.map((k) => (
        <button
          key={k.key}
          onClick={() => onChange(k.key)}
          className={`flex-1 rounded-full px-4 py-1.5 text-[13px] transition-all ${
            active === k.key ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-4 hover:text-ink"
          }`}
        >
          {k.label}
        </button>
      ))}
    </div>
  );
}

function Archive({ kind, current, onSelect }: { kind: string; current: string; onSelect: (key: string) => void }) {
  const [open, setOpen] = useState(true);
  const entries = REPORT_INDEX[kind] ?? [];
  return (
    <aside className="hidden lg:flex w-[264px] shrink-0 flex-col border-r border-line bg-surface/60 pr-3">
      <div className="pb-4 pt-2">
        <PillTabs active={kind} onChange={() => {}} />
      </div>
      <div className="border-b border-line-strong pb-2 pl-1 text-[11px] font-semibold tracking-[0.3em] text-ink">往期</div>
      <nav className="flex-1 overflow-y-auto pb-6">
        <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="border-b border-line">
          <summary className="flex h-11 items-center gap-1.5 pl-1 pr-1.5 text-[13px] text-ink cursor-pointer hover:text-accent list-none">
            <span className={`transition-transform ${open ? "rotate-90" : ""}`}>›</span>
            <span className="flex-1 font-semibold">2026年10月</span>
            <span className="num text-[11.5px] text-ink-4">{entries.length}</span>
          </summary>
          <ul className="space-y-0.5 pb-3">
            {entries.map((e) => {
              const on = e.key === current;
              const big = kind === "daily" ? e.key.slice(8) : e.key.includes("W") ? e.key.slice(6) : e.key.slice(5);
              return (
                <li key={e.key}>
                  <button
                    onClick={() => onSelect(e.key)}
                    className={`w-full flex gap-3 rounded-[8px] py-2.5 pl-2.5 pr-2 text-left transition-colors ${on ? "bg-accent-soft" : "hover:bg-bg-sunk"}`}
                  >
                    <span className={`num text-[19px] leading-none ${on ? "text-accent font-bold" : "text-ink"}`}>{big}</span>
                    <span className={`line-clamp-2 text-[12.5px] leading-[18px] ${on ? "font-semibold text-ink" : "text-ink-2"}`}>
                      {e.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      </nav>
    </aside>
  );
}

function Paper() {
  const r = CURRENT_REPORT;
  return (
    <article className="bg-surface border border-line rounded-[14px] px-6 py-6 lg:px-10 lg:py-8">
      {/* 报头 */}
      <div className="flex items-center justify-between text-[12px] text-ink-4">
        <span className="num">{r.date}</span>
        <span className="tracking-[0.3em] hidden sm:inline">洞察 · 深度 · 前瞻</span>
        <span>企业版</span>
      </div>
      <div className="flex items-stretch justify-between gap-6 py-6">
        <div className="flex flex-col justify-center min-w-0">
          <h1 className="editorial-headline text-[40px] lg:text-[54px] leading-none text-ink">{r.title}</h1>
          <p className="mt-3 text-[11.5px] tracking-[0.36em] text-ink-4">EVSIR ENTERPRISE</p>
        </div>
        {/* 报眼 */}
        <div className="flex shrink-0 items-stretch well rounded-[10px]">
          <div className="flex w-[112px] lg:w-[140px] flex-col items-center justify-center px-2 py-3 text-center">
            <span className="text-[11px] tracking-[0.2em] text-ink-4">第 214 期</span>
            <span className="num mt-2 text-[44px] lg:text-[56px] leading-[0.95] tracking-[-0.04em] text-ink">11</span>
            <span className="mt-2 text-[11.5px] text-ink-2">10月</span>
            <span className="text-[11.5px] text-ink-4">星期六</span>
          </div>
        </div>
      </div>
      {/* 数据带 */}
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-1.5 border-y border-line-strong py-3">
        {r.metrics.map((m) => (
          <span key={m.unit} className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="num text-[22px] font-bold text-ink">{m.value}</span>
            <span className="text-[12px] text-ink-4">{m.unit}</span>
          </span>
        ))}
        <span className="ml-auto text-[12px] text-ink-4">约 8 分钟读完</span>
      </div>
      {/* 头条 */}
      <div className="py-6 border-b border-line">
        <p className="text-[11px] font-semibold tracking-[0.2em] text-accent mb-2">今日头条</p>
        <p className="editorial-headline text-[20px] leading-[1.6] text-ink">{r.lead}</p>
      </div>
      {/* 版面 */}
      {r.sections.map((sec) => (
        <section key={sec.name} className="py-6 border-b border-line last:border-0">
          <h2 className="text-[13px] font-bold tracking-[0.2em] text-ink border-b-2 border-ink inline-block pb-1.5 mb-2">{sec.name}</h2>
          <div className="grid md:grid-cols-2 gap-x-8">
            {sec.stories.map((s) => (
              <article key={s.title} className="py-4 border-b border-line-soft last:border-0">
                <div className="text-[12px] text-ink-4">{s.source}</div>
                <h3 className="mt-1.5 text-[16px] font-bold leading-[1.5] text-ink hover:text-accent cursor-pointer">{s.title}</h3>
                <p className="mt-1.5 text-[13px] leading-[1.7] text-ink-3">{s.summary}</p>
                <span className="mt-2 inline-block text-[12px] text-ink-4 hover:text-accent cursor-pointer">阅读原文 →</span>
              </article>
            ))}
          </div>
        </section>
      ))}
      {/* 期号导航 */}
      <div className="flex items-center justify-between pt-6 text-[13px]">
        <span className="text-ink-4 hover:text-accent cursor-pointer">← 上一期 10-10</span>
        <span className="text-ink-4 hover:text-accent cursor-pointer">下一期 →</span>
      </div>
    </article>
  );
}

export default function Reports() {
  const [kind, setKind] = useState("daily");
  const [current, setCurrent] = useState(REPORT_INDEX.daily[0].key);
  const switchKind = (k: string) => {
    setKind(k);
    setCurrent((REPORT_INDEX[k] ?? [])[0]?.key ?? "");
  };
  return (
    <div className="lg:-my-6">
      <div className="lg:hidden mb-4">
        <PillTabs active={kind} onChange={switchKind} />
      </div>
      <div className="flex gap-8">
        <Archive kind={kind} current={current} onSelect={setCurrent} />
        <div className="min-w-0 flex-1 py-2 lg:py-8 max-w-[880px]">
          <Paper />
          <p className="text-[11.5px] text-ink-4 mt-4 text-center">日报 / 周报 / 月报由 C 端同一报告管道生成，B 端直接复用 · 精选周报见运营独立编撰</p>
        </div>
      </div>
    </div>
  );
}
