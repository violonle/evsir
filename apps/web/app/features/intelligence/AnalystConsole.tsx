import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { useReader } from "../../lib/reader-context";

interface AnalystCitations {
  signals: Array<{ id: string; slug: string; title: string; source: string; score: number }>;
  trends: Array<{
    id: string;
    slug: string;
    name: string;
    recentCount: number;
    previousCount: number;
    direction: "up" | "down" | "flat" | "new";
    trendScore: number | null;
  }>;
  reports: Array<{ id: string; trend: string; period: string }>;
}

interface AnalystResult {
  answer: string;
  citations: AnalystCitations;
}

interface AnalystHistoryItem extends AnalystResult {
  id: number;
  query: string;
  createdAt: string;
}

const directionLabel = { up: "上升", down: "回落", flat: "持平", new: "新出现" } as const;

export function AnalystConsole() {
  const { reader, csrf, loading: readerLoading } = useReader();
  const sessionReady = !!reader && reader.plan === "premium" && !!csrf && reader.capabilities.analystEnabled;
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<AnalystResult | null>(null);
  const [history, setHistory] = useState<AnalystHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const response = await fetch("/api/member/analyst", { cache: "no-store" });
      const data = await response.json() as { history?: AnalystHistoryItem[]; detail?: string };
      if (!response.ok) throw new Error(data.detail ?? "分析历史暂时无法加载。");
      setHistory(data.history ?? []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "分析历史暂时无法加载。");
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (sessionReady) void loadHistory();
  }, [sessionReady, loadHistory]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sessionReady || !csrf || query.trim().length < 3) return;

    setLoading(true);
    setMessage("");
    setResult(null);
    try {
      const response = await fetch("/api/member/analyst", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ query }),
      });
      const data = await response.json() as AnalystResult & { detail?: string };
      if (!response.ok) throw new Error(data.detail ?? "无法执行分析查询。");
      setResult(data);
      await loadHistory();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "无法执行分析查询。");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="rounded-panel bg-bg-sunk/60 p-5">
        <textarea
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          rows={4}
          maxLength={2000}
          placeholder="如果自动驾驶供应商在中国市场整合，会带来哪些变化？"
          className="w-full resize-none rounded-control border border-line bg-bg px-4 py-3 text-[13px] leading-6 text-ink placeholder:text-ink-4 focus:border-accent focus:outline-none"
        />
        <div className="mt-3 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <p className="text-[11.5px] text-ink-4">
            {readerLoading ? "正在确认账户…" : sessionReady ? "高级分析师查询使用当前信号和趋势数据。" : "账户会话尚未同步；刷新或重新登录后即可提问。"}
          </p>
          <button
            type="submit"
            disabled={!sessionReady || loading || query.trim().length < 3}
            className="inline-flex h-10 items-center justify-center rounded-control bg-hot px-4 text-[13px] font-medium text-[#231306] transition hover:opacity-90 disabled:cursor-default disabled:opacity-50"
          >
            {loading ? "分析中" : "向分析师提问"}
          </button>
        </div>
      </form>

      {message && <p role="alert" className="text-[12.5px] text-hot">{message}</p>}

      {history.length > 0 && (
        <section className="rounded-panel bg-bg-sunk/60 p-5">
          <h2 className="text-[11px] font-semibold tracking-[0.14em] text-ink-4">近期查询</h2>
          <div className="mt-3 space-y-2">
            {history.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setQuery(item.query);
                  setResult({ answer: item.answer, citations: item.citations });
                }}
                className="block w-full py-3 text-left text-[12.5px] text-ink-2 hover:text-accent"
              >
                <span className="line-clamp-1">{item.query}</span>
                <span className="mono mt-1 block text-[10.5px] text-ink-4">{new Date(item.createdAt).toLocaleString("zh-CN")}</span>
              </button>
            ))}
          </div>
          {loadingHistory && <p className="mt-2 text-[10.5px] text-ink-4">正在更新历史…</p>}
        </section>
      )}

      {result && (
        <section className="space-y-4">
          <article className="rounded-panel bg-bg-sunk/60 p-5">
            <h2 className="text-[11px] font-semibold tracking-[0.14em] text-ink-4">分析报告</h2>
            <pre className="mt-3 whitespace-pre-wrap font-sans text-[13px] leading-7 text-ink">{result.answer}</pre>
          </article>

          <div className="grid gap-4 md:grid-cols-2">
            <CitationCard title="信号引用" empty="无匹配信号。">
              {result.citations.signals.map((signal) => (
                <Link key={signal.id} to={`/items/${encodeURIComponent(signal.slug)}`} className="block text-[12.5px] leading-6 text-ink-2 hover:text-accent">
                  {signal.title}
                  <span className="block text-[10.5px] text-ink-4">{signal.source} · 评分 {Math.round(signal.score)}</span>
                </Link>
              ))}
            </CitationCard>
            <CitationCard title="趋势背景" empty="无匹配趋势。">
              {result.citations.trends.map((trend) => (
                <Link key={trend.id} to={`/trends/${encodeURIComponent(trend.slug)}`} className="block text-[12.5px] leading-6 text-ink-2 hover:text-accent">
                  {trend.name}
                  <span className="block text-[10.5px] text-ink-4">
                    近 7 日 {trend.recentCount} 条 · 前 7 日 {trend.previousCount} 条 · {directionLabel[trend.direction]}
                    {trend.trendScore !== null ? ` · 趋势分 ${Math.round(trend.trendScore)}` : ""}
                  </span>
                </Link>
              ))}
            </CitationCard>
          </div>
        </section>
      )}
    </div>
  );
}

function CitationCard({ title, empty, children }: { title: string; empty: string; children: ReactNode }) {
  const hasChildren = Array.isArray(children) ? children.length > 0 : !!children;
  return (
    <section className="rounded-panel bg-bg-sunk/60 p-5">
      <h3 className="text-[11px] font-semibold tracking-[0.14em] text-ink-4">{title}</h3>
      <div className="mt-3 space-y-3">{hasChildren ? children : <p className="text-[12px] text-ink-4">{empty}</p>}</div>
    </section>
  );
}
