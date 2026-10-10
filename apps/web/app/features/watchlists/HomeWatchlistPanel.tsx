import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useReader } from "../../lib/reader-context";

interface WatchlistItem {
  id: number;
  kind: "entity" | "topic" | "keyword";
  term: string;
}

const kindLabels: Record<WatchlistItem["kind"], string> = {
  entity: "公司 / 主体",
  topic: "话题",
  keyword: "关键词",
};

export function HomeWatchlistPanel() {
  const { reader, loading: readerLoading } = useReader();
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (readerLoading) return;
    if (!reader) {
      setItems([]);
      setUnavailable(false);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    fetch("/api/member/watchlists", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("watchlist unavailable");
        return await response.json() as { watchlists?: WatchlistItem[] };
      })
      .then((data) => {
        if (!active) return;
        setItems((data.watchlists ?? []).slice(0, 4));
        setUnavailable(false);
      })
      .catch(() => {
        if (active) setUnavailable(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [reader, readerLoading]);

  if (readerLoading || loading) return <p className="py-3 text-[12px] text-ink-4">正在加载观察清单…</p>;
  if (!reader) {
    return (
      <p className="py-3 text-[12px] leading-relaxed text-ink-3">
        <Link to="/sign-in?return=%2Fwatchlists" className="text-accent hover:underline">登录</Link>后查看公司、话题和关键词观察项。
      </p>
    );
  }
  if (unavailable) return <p className="py-3 text-[12px] text-ink-4">观察清单暂时无法加载。</p>;
  if (items.length === 0) {
    return <p className="py-3 text-[12px] leading-relaxed text-ink-3">保存公司、话题或关键词，持续跟踪相关动态。</p>;
  }

  return (
    <ul>
      {items.map((item) => (
        <li key={item.id} className="flex items-center justify-between gap-3 border-b border-line-soft py-2 text-[12.5px]">
          <span className="truncate text-ink-2">{item.term}</span>
          <span className="shrink-0 text-[10.5px] text-ink-4">{kindLabels[item.kind]}</span>
        </li>
      ))}
    </ul>
  );
}
