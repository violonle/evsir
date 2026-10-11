import { useState } from "react";
import type { FeedItem, HotEntry, Trend } from "../data/mock";
import type { ApiFeedItem, ApiHotEntry, ApiTrend } from "../lib/api";
import { B_CATEGORIES } from "../data/mock";

/** 统一的情报卡片数据 */
export interface CardItem {
  id: string;
  title: string;
  summary: string | null;
  source: string;
  score: number;
  reason: string | null;
  publishedAt: string;
  selected?: boolean;
  categoryLabel?: string;
}

export function adaptFeedItem(it: ApiFeedItem): CardItem {
  return {
    id: it.id,
    title: it.title,
    summary: it.summary,
    source: it.source.name,
    score: it.score,
    reason: it.reason,
    publishedAt: it.timelineAt.slice(5, 16).replace("T", " "),
    selected: it.selected,
  };
}

/** C 端 FeedItem 风格的情报卡片 */
export function FeedCard({ item }: { item: CardItem | FeedItem }) {
  const [starred, setStarred] = useState(false);
  const cat = "category" in item ? B_CATEGORIES.find((c) => c.key === item.category)?.label : item.categoryLabel;
  return (
    <article className="card card-hover px-5 pt-4 pb-4 animate-fade-up">
      <header className="flex items-center gap-2 text-[12.5px] text-ink-4">
        <span className="truncate">{item.source}</span>
        {item.selected && (
          <span className="badge bg-accent-soft text-accent-ink">精选</span>
        )}
        <span className="ml-auto flex items-center gap-2">
          <span className="score-pill">{item.score}</span>
          <button
            onClick={() => setStarred(!starred)}
            title={starred ? "取消收藏" : "收藏"}
            className={`text-[16px] transition-colors ${starred ? "text-accent" : "text-ink-4 hover:text-ink-2"}`}
          >
            {starred ? "★" : "☆"}
          </button>
        </span>
      </header>
      <h3 className="mt-2 text-[16.5px] font-bold leading-[1.55] text-ink hover:text-accent cursor-pointer">
        {item.title}
      </h3>
      <p className="mt-1.5 text-[14px] leading-[1.75] text-ink-3 line-clamp-2">{item.summary}</p>
      <div className="mt-2.5 rounded-[9px] bg-bg-sunk px-3 py-2">
        <p className="text-[12.5px] leading-[1.65] text-ink-3 line-clamp-2">
          <span className="text-accent-ink font-medium">推荐理由：</span>{item.reason}
        </p>
      </div>
      <footer className="mt-2.5 flex items-center gap-3 text-[11.5px] text-ink-4">
        <span>{cat}</span>
        <span className="num">{item.publishedAt}</span>
        <span className="ml-auto hover:text-accent cursor-pointer">查看原文 →</span>
      </footer>
    </article>
  );
}

/** C 端 HotTopics 风格：热点条 */
const RANK_STYLE = ["text-[15px] font-black text-rank-1", "text-[15px] font-black text-rank-2", "text-[15px] font-black text-rank-3"];

export function TrendMark({ trend }: { trend: HotEntry["trend"] }) {
  if (trend === "up") return <span className="text-hot text-[13px]" title="热度上升">▲</span>;
  if (trend === "down") return <span className="text-ink-4 text-[13px]" title="热度回落">▼</span>;
  if (trend === "new") return <span className="badge bg-accent-soft text-accent-ink">新</span>;
  return <span className="text-ink-4 text-[13px]" title="持平">－</span>;
}

export function adaptHot(e: ApiHotEntry): HotEntry {
  return { rank: e.rank, title: e.title, heat: e.heat, trend: e.trend === "unknown" ? "flat" : e.trend, participants: 0 };
}

export function HotStrip({ entries }: { entries: (HotEntry | ApiHotEntry)[] }) {
  const list: HotEntry[] = entries.map((e) => ("participants" in e ? (e as HotEntry) : adaptHot(e as ApiHotEntry)));
  return (
    <section className="card relative mb-6 overflow-hidden px-5 pb-2 pt-4">
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(120%_90%_at_100%_0%,var(--accent-soft),transparent_55%)]" />
      <div className="relative mb-1 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[14px] font-semibold text-ink">
          <span className="live-dot" />
          当前热点
        </h2>
        <span className="text-[12.5px] text-ink-3 hover:text-accent cursor-pointer">完整榜单 →</span>
      </div>
      <ol className="relative">
        {list.slice(0, 5).map((e, i) => (
          <li key={e.rank} className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-[8px] px-2 py-2 -mx-2 hover:bg-bg-sunk/70 cursor-pointer">
            <span className={`num text-center leading-none ${RANK_STYLE[i] ?? "text-[14px] font-bold text-rank-rest"}`}>{e.rank}</span>
            <span className="truncate text-[14px] font-semibold text-ink">{e.title}</span>
            <span className="flex items-center gap-2.5">
              <span className="whitespace-nowrap text-[12.5px] text-ink-4">
                <span className="num text-[13.5px] font-semibold text-ink-2">{e.heat.toLocaleString()}</span> 热度
              </span>
              <TrendMark trend={e.trend} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** 趋势迷你折线图（SVG sparkline） */
export function Spark({ values, width = 84, height = 24 }: { values: number[]; width?: number; height?: number }) {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = height - ((v - min) / (max - min || 1)) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  return (
    <svg width={width} height={height} className="text-accent">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function adaptTrend(t: ApiTrend): Trend {
  return {
    slug: t.slug, name: t.name, direction: t.direction,
    recentCount: t.recentCount, spark: t.dailyCounts.map((d) => d.count),
  };
}

export function TrendRow({ trend }: { trend: Trend | ApiTrend }) {
  const tr = "dailyCounts" in trend ? adaptTrend(trend as ApiTrend) : (trend as Trend);
  const trend2 = tr;
  const dirLabel = { up: "上升", down: "回落", flat: "持平", new: "新出现" }[trend2.direction];
  const dirColor = trend2.direction === "up" || trend2.direction === "new" ? "text-ok-ink" : "text-ink-4";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_84px] items-center gap-2 py-3 border-b border-line-soft last:border-0 cursor-pointer group">
      <div className="min-w-0">
        <div className="truncate text-[13px] font-medium text-ink group-hover:text-accent">{trend2.name}</div>
        <div className="text-[11px] text-ink-4 mt-0.5">近 7 日 <span className="num">{trend2.recentCount}</span> 条 · <span className={dirColor}>{dirLabel}</span></div>
      </div>
      <Spark values={trend2.spark} />
    </div>
  );
}
