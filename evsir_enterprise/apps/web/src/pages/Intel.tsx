import { useEffect, useState } from "react";
import { B_CATEGORIES, CHANNELS, FEED, HOT, TRENDS, WATCHLIST, WATCH_TYPE_LABEL } from "../data/mock";
import { FeedCard, HotStrip, TrendRow, adaptFeedItem, type CardItem } from "../components/feed";
import { api, type ApiHotEntry, type ApiTrend } from "../lib/api";
import type { HotEntry, Trend } from "../data/mock";

export default function Intel() {
  const [cat, setCat] = useState<string | null>(null);
  const [channel, setChannel] = useState("all");
  const [watch, setWatch] = useState(WATCHLIST);
  const [newWatch, setNewWatch] = useState("");
  const [items, setItems] = useState<CardItem[]>(FEED);
  const [hot, setHot] = useState<(HotEntry | ApiHotEntry)[]>(HOT);
  const [trends, setTrends] = useState<(Trend | ApiTrend)[]>(TRENDS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.intel(cat, channel).then((d) => {
      if (d) setItems(d.cards.map((c) => adaptFeedItem(c.item)));
      setLoading(false);
    });
  }, [cat, channel]);

  useEffect(() => {
    api.hot().then((d) => { if (d && d.length) setHot(d); });
    api.trends().then((d) => { if (d && d.length) setTrends(d); });
  }, []);

  const addWatch = () => {
    const name = newWatch.trim();
    if (!name) return;
    setWatch([...watch, { id: `w${Date.now()}`, name, type: "keyword" as const, updates: 0 }]);
    setNewWatch("");
  };

  return (
    <div>
      <div className="editorial-headline text-[26px] text-ink mb-4">精选</div>

      <div className="flex items-center gap-2 mb-3">
        {CHANNELS.map((c) => (
          <button key={c.key} onClick={() => setChannel(c.key)}
            className={`text-[13px] px-1 py-1 ${channel === c.key ? "font-bold text-ink border-b-2 border-accent" : "text-ink-4 hover:text-ink"}`}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="flex gap-2 mb-6 overflow-x-auto pb-1">
        <button onClick={() => setCat(null)} className={`cat-tab ${cat === null ? "active" : ""}`}>全部</button>
        {B_CATEGORIES.map((c) => (
          <button key={c.key} onClick={() => setCat(c.key)} className={`cat-tab ${cat === c.key ? "active" : ""}`}>
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_290px]">
        <div className="min-w-0">
          {!cat && channel === "all" && <HotStrip entries={hot} />}
          {loading ? (
            <div className="card p-10 text-center text-[13px] text-ink-4">加载中…</div>
          ) : (
            <div className="space-y-4">
              {items.map((it) => <FeedCard key={it.id} item={it} />)}
            </div>
          )}
          {!loading && items.length === 0 && (
            <div className="card p-10 text-center text-[13px] text-ink-4">该分类暂无情报</div>
          )}
        </div>

        <aside className="hidden xl:block space-y-7">
          <section>
            <div className="flex items-center justify-between mb-1">
              <h3 className="section-title !text-[15px]">趋势雷达</h3>
              <span className="text-[12px] text-ink-4 hover:text-accent cursor-pointer">更多 →</span>
            </div>
            <div>{trends.slice(0, 4).map((t) => <TrendRow key={t.slug} trend={t} />)}</div>
          </section>

          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="section-title !text-[15px]">观察清单</h3>
              <span className="text-[12px] text-ink-4 hover:text-accent cursor-pointer">管理 →</span>
            </div>
            <div className="card !rounded-[10px] p-3">
              <ul className="divide-y divide-[var(--line-soft)]">
                {watch.map((w) => (
                  <li key={w.id} className="flex items-center gap-2 py-2 text-[13px]">
                    <span className="badge bg-bg-sunk text-ink-3">{WATCH_TYPE_LABEL[w.type]}</span>
                    <span className="font-medium text-ink truncate">{w.name}</span>
                    {w.updates > 0 && <span className="ml-auto badge bg-hot-soft text-hot num">+{w.updates}</span>}
                    <button
                      onClick={() => setWatch(watch.filter((x) => x.id !== w.id))}
                      className="text-ink-4 hover:text-hot text-[14px] ml-1"
                      title="移除"
                    >×</button>
                  </li>
                ))}
              </ul>
              <div className="flex gap-2 mt-2">
                <input
                  value={newWatch}
                  onChange={(e) => setNewWatch(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addWatch()}
                  placeholder="添加公司 / 关键词…"
                  className="field !py-1.5 !text-[12.5px]"
                />
                <button onClick={addWatch} className="btn-primary !py-1.5 !px-3 !text-[12.5px] shrink-0">添加</button>
              </div>
            </div>
            <p className="text-[11px] text-ink-4 mt-2">与 C 端主站观察清单同步，新增动态实时提醒</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
