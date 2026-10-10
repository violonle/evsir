import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { buttonClass } from "../components/ui/Controls";
import { IconClose } from "../components/icons";
import { useReader } from "../lib/reader-context";
import { pageMeta } from "../lib/seo";

interface Match { id: string; title: string; summary: string | null; timelineAt: string; }
interface WatchItem { id: number; kind: "entity" | "topic" | "keyword"; term: string; createdAt: string; matches: Match[]; }
const KIND_LABEL: Record<WatchItem["kind"], string> = { entity: "公司 / 主体", topic: "话题", keyword: "关键词" };

export function meta() { return pageMeta({ title: "观察清单", description: "持续查看公司、话题和关键词相关的公开汽车情报。", path: "/watchlists", noindex: true }); }

export default function WatchlistsPage() {
  const { reader, csrf, loading: readerLoading } = useReader();
  const [items, setItems] = useState<WatchItem[]>([]);
  const [limit, setLimit] = useState<number | null>(null);
  const [kind, setKind] = useState<WatchItem["kind"]>("entity");
  const [term, setTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState(false);

  async function load() {
    const response = await fetch("/api/member/watchlists", { cache: "no-store" });
    const data = await response.json() as { watchlists?: WatchItem[]; detail?: string; limit?: number | null };
    if (!response.ok) throw new Error(data.detail ?? "观察清单暂时无法加载。");
    setItems(data.watchlists ?? []);
    setLimit(data.limit ?? null);
  }

  useEffect(() => {
    if (readerLoading) return;
    if (!reader) { setLoading(false); return; }
    let active = true;
    load().catch((reason: unknown) => { if (active) { setError(true); setMessage(reason instanceof Error ? reason.message : "观察清单暂时无法加载。"); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reader, readerLoading]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csrf) return;
    setBusy(true); setError(false); setMessage(null);
    try {
      const response = await fetch("/api/member/watchlists", { method: "POST", headers: { "Content-Type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ kind, term }) });
      const data = await response.json() as { detail?: string };
      if (!response.ok) throw new Error(data.detail ?? "未能添加观察项。");
      setTerm(""); await load(); setMessage("已加入观察清单。");
    } catch (reason) { setError(true); setMessage(reason instanceof Error ? reason.message : "未能添加观察项。"); }
    finally { setBusy(false); }
  }

  async function remove(id: number) {
    if (!csrf) return;
    try {
      const response = await fetch(`/api/member/watchlists/${id}`, { method: "DELETE", headers: { "x-csrf-token": csrf } });
      if (!response.ok) throw new Error("无法移除该观察项。");
      setItems((current) => current.filter((item) => item.id !== id));
    } catch (reason) { setError(true); setMessage(reason instanceof Error ? reason.message : "无法移除该观察项。"); }
  }

  if (readerLoading || loading) return (
    <div className="w-full pb-12">
      <header className="border-b border-line pb-5 pt-4 lg:pt-1">
        <h1 className="editorial-headline text-[27px] font-semibold text-ink">观察清单</h1>
        <p className="mt-2 text-[13px] leading-6 text-ink-3">监控公司、话题和关键词，持续查看相关精选情报。</p>
      </header>
      <p className="py-8 text-[13px] text-ink-3">正在加载观察清单…</p>
    </div>
  );

  if (!reader) return (
    <div className="w-full pb-12">
      <header className="border-b border-line pb-5 pt-4 lg:pt-1">
        <h1 className="editorial-headline text-[27px] font-semibold text-ink">观察清单</h1>
        <p className="mt-2 text-[13px] leading-6 text-ink-3">监控公司、话题和关键词，持续查看相关精选情报。</p>
      </header>
      <section className="mt-5 flex flex-col gap-5 border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">登录后管理个人观察项</h2>
          <p className="mt-1.5 text-[13px] leading-6 text-ink-3">保存公司、车型、话题或关键词，并查看最近匹配的公开精选报道。</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link to="/sign-in?return=%2Fwatchlists" className={buttonClass("primary")}>登录</Link>
          <Link to="/sign-up?return=%2Fwatchlists" className={buttonClass("secondary")}>注册</Link>
        </div>
      </section>
    </div>
  );

  return (
    <div className="w-full pb-12">
      <header className="flex flex-col gap-4 border-b border-line pb-5 pt-4 sm:flex-row sm:items-end sm:justify-between lg:pt-1">
        <div>
          <h1 className="editorial-headline text-[27px] font-semibold text-ink">观察清单</h1>
          <p className="mt-2 text-[13px] leading-6 text-ink-3">监控公司、话题和关键词；每项展示最近 5 条匹配的公开精选报道。</p>
        </div>
        <div className="text-[12px] text-ink-4 sm:text-right">
          <span>已保存 {items.length} 项{limit === null ? " · 不限数量" : ` · ${reader.plan === "premium" ? "当前会员方案" : "免费方案"}上限 ${limit} 项`}</span>
          {reader.plan === "free" && <Link to="/pricing" className="ml-2 font-medium text-accent hover:underline">升级会员</Link>}
        </div>
      </header>

      <section className="mt-5 border border-line bg-surface p-5">
        <h2 className="text-[14px] font-semibold text-ink">观察清单说明</h2>
        <p className="mt-1.5 text-[13px] leading-6 text-ink-3">观察项会匹配已公开的精选情报，帮助你持续回看与公司、车型、话题和关键词相关的动态。</p>
      </section>

      <form onSubmit={add} className="mt-5 grid gap-3 border-y border-line py-5 sm:grid-cols-[180px_minmax(0,1fr)_132px] sm:items-center">
        <label className="sr-only" htmlFor="watch-kind">观察类型</label>
        <select id="watch-kind" value={kind} onChange={(event) => setKind(event.target.value as WatchItem["kind"])} className="h-10 rounded-control border border-line bg-bg px-3 text-[12.5px] text-ink outline-none focus:border-accent">
          {Object.entries(KIND_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <label className="sr-only" htmlFor="watch-term">观察内容</label>
        <input id="watch-term" value={term} onChange={(event) => setTerm(event.target.value)} required minLength={2} maxLength={80} placeholder="例如：比亚迪、固态电池、城市领航" className="h-10 min-w-0 rounded-control border border-line bg-bg px-3 text-[13px] text-ink outline-none placeholder:text-ink-4 focus:border-accent" />
        <button type="submit" disabled={busy || (limit !== null && items.length >= limit)} className={`${buttonClass("primary")} justify-center disabled:opacity-60`}>{busy ? "添加中…" : "添加观察项"}</button>
      </form>
      <p role={error ? "alert" : "status"} className={`min-h-5 text-[12px] ${error ? "text-hot" : "text-ink-3"}`}>{message}</p>

      {items.length === 0 ? (
        <div className="border-y border-line py-12 text-center text-[13px] text-ink-3">清单还是空的。先添加一家公司、话题或关键词。</div>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {items.map((item) => (
            <li key={item.id} className="py-5">
              <div className="flex items-start gap-3 sm:items-center">
                <span className="shrink-0 border border-line px-2 py-1 text-[10.5px] font-medium text-ink-3">{KIND_LABEL[item.kind]}</span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[15px] font-semibold text-ink">{item.term}</h2>
                  <p className="mt-1 text-[11.5px] text-ink-4">{item.matches.length > 0 ? `${item.matches.length} 条近期匹配报道` : "当前没有匹配到近期精选报道"}</p>
                </div>
                <button type="button" aria-label={`移除${item.term}`} title="移除" onClick={() => void remove(item.id)} className="grid size-8 shrink-0 place-items-center text-ink-4 transition-colors hover:bg-bg-sunk hover:text-ink"><IconClose size={15} /></button>
              </div>
              {item.matches.length > 0 && (
                <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
                  {item.matches.map((match) => (
                    <li key={match.id} className="border-t border-line-soft py-3">
                      <Link to={`/items/${match.id}`} className="text-[12.5px] font-medium leading-5 text-ink-2 hover:text-accent">{match.title}</Link>
                      {match.summary && <p className="mt-1 line-clamp-2 text-[11.5px] leading-5 text-ink-4">{match.summary}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[11px] leading-5 text-ink-4">此清单按公开精选资料匹配，不会触发后台采集或邮件告警。</p>
    </div>
  );
}
