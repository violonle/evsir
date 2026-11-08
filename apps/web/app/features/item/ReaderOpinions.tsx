import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { useReader } from "../../lib/reader-context";

const SENTIMENTS = ["利好", "利空", "炒作", "转折", "观望"] as const;
type Sentiment = typeof SENTIMENTS[number];
type Interaction = "insight" | "agree" | "disagree";
interface Opinion {
  id: string;
  userKey: string;
  userLabel: string | null;
  industryTag: Sentiment;
  content: string;
  insightCount: number;
  agreeCount: number;
  disagreeCount: number;
  createdAt: string;
  userInteractions: Interaction[];
}

function getAnonymousKey(): string {
  let key = localStorage.getItem("evsir_opinion_user");
  if (!key) {
    key = `anon-${window.crypto.randomUUID()}`;
    localStorage.setItem("evsir_opinion_user", key);
  }
  return key;
}

function opinionDate(value: string): string {
  return new Date(value).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function ReaderOpinions({ signalId }: { signalId: string }) {
  const { reader, csrf, loading: readerLoading, refresh } = useReader();
  const { pathname, search } = useLocation();
  const [opinions, setOpinions] = useState<Opinion[]>([]);
  const [count, setCount] = useState(0);
  const [expanded, setExpanded] = useState(true);
  const [content, setContent] = useState("");
  const [sentiment, setSentiment] = useState<Sentiment>(SENTIMENTS[0]);
  const [userKey, setUserKey] = useState("");
  const [userLabel, setUserLabel] = useState("EVSir游客");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [interacting, setInteracting] = useState<Set<string>>(() => new Set());
  const interactionLocks = useRef(new Set<string>());
  const [error, setError] = useState("");

  useEffect(() => {
    if (readerLoading) return;
    if (reader) {
      setUserKey(String(reader.id));
      setUserLabel(reader.displayName?.trim() || "EVSir用户");
    } else {
      setUserKey(getAnonymousKey());
      setUserLabel("EVSir游客");
    }
  }, [reader, readerLoading]);

  const loadOpinions = useCallback(async (signal?: AbortSignal) => {
    if (!userKey) return;
    setLoading(true);
    try {
      const response = await fetch(`/api/opinions?signalId=${encodeURIComponent(signalId)}`, {
        headers: { "x-user-key": userKey },
        cache: "no-store",
        signal,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? data.error ?? "加载观点失败");
      setOpinions(Array.isArray(data.opinions) ? data.opinions : []);
      setCount(Number(data.count ?? data.opinions?.length ?? 0));
      setError("");
    } catch (cause) {
      if (signal?.aborted) return;
      setError(cause instanceof Error ? cause.message : "加载观点失败");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [signalId, userKey]);

  useEffect(() => {
    const controller = new AbortController();
    void loadOpinions(controller.signal);
    return () => controller.abort();
  }, [loadOpinions]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = content.trim();
    if (!text || busy || !userKey) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/opinions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-user-key": userKey,
          ...(reader && csrf ? { "x-csrf-token": csrf } : {}),
        },
        body: JSON.stringify({ signalId, content: text, industryTag: sentiment, userLabel }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) await refresh();
        throw new Error(data.detail ?? data.error ?? "提交失败");
      }
      setContent("");
      setSentiment(SENTIMENTS[0]);
      await loadOpinions();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交失败");
    } finally {
      setBusy(false);
    }
  };

  const handleInteract = async (opinionId: string, type: Interaction) => {
    if (!userKey || interactionLocks.current.has(opinionId)) return;
    interactionLocks.current.add(opinionId);
    setInteracting((current) => new Set(current).add(opinionId));
    setError("");
    try {
      const response = await fetch("/api/opinions/interact", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-user-key": userKey,
          ...(reader && csrf ? { "x-csrf-token": csrf } : {}),
        },
        body: JSON.stringify({ opinionId, type }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail ?? data.error ?? "互动失败");
      await loadOpinions();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "互动失败");
    } finally {
      interactionLocks.current.delete(opinionId);
      setInteracting((current) => {
        const next = new Set(current);
        next.delete(opinionId);
        return next;
      });
    }
  };

  const returnTo = encodeURIComponent(`${pathname}${search}`);
  return (
    <section className="mt-8 border border-line bg-bg-sunk p-4 sm:p-5" aria-label="读者互动">
      <div className="mb-4 flex items-center justify-between gap-4 border-b border-line pb-3">
        <div>
          <h2 className="text-[13px] font-semibold tracking-[0.12em] text-ink-3">读者互动</h2>
          {!reader && (
            <p className="mt-1 text-[12.5px] text-ink-3">
              您可以 <Link to={`/sign-in?return=${returnTo}`} className="text-ink hover:underline">登录</Link>
              /<Link to={`/sign-up?return=${returnTo}`} className="text-ink hover:underline">注册</Link> 后再发表
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="text-[12px] text-ink-4">{reader ? (reader.displayName || "已登录") : "轻社交"}</span>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-3 text-[14px] font-semibold text-ink">
          <div className="flex items-center gap-2">
            <span>行业观点</span>
            <span className="rounded bg-bg px-2 py-0.5 text-[12px] text-ink-3">{loading ? "…" : count}</span>
          </div>
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)} className="text-[12px] text-ink-3 hover:text-ink">
            {expanded ? "收起" : "展开"}
          </button>
        </div>

        {expanded && (
          <div className="mt-3">
            {opinions.length > 0 && (
              <div className="mb-4 space-y-3">
                {opinions.map((opinion) => (
                  <article key={opinion.id} className="rounded-control border border-line-soft bg-bg p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="rounded bg-bg px-2 py-0.5 text-[11px] text-ink-3">{opinion.userLabel || (opinion.userKey.startsWith("anon-") ? "EVSir游客" : "EVSir用户")}</span>
                      <span className="text-[11px] text-ink-4">{opinion.industryTag}</span>
                      <time dateTime={opinion.createdAt} className="ml-auto text-[11px] text-ink-4">{opinionDate(opinion.createdAt)}</time>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-ink-2">{opinion.content}</p>
                    <div className="mt-2 flex gap-3">
                      {([ ["insight", "有见地", opinion.insightCount], ["agree", "认同", opinion.agreeCount], ["disagree", "不认同", opinion.disagreeCount] ] as const).map(([type, label, value]) => {
                        const active = opinion.userInteractions?.includes(type) ?? false;
                        return (
                          <button key={type} type="button" aria-pressed={active} disabled={interacting.has(opinion.id)} onClick={() => void handleInteract(opinion.id, type)} className={`text-[11.5px] transition-colors disabled:cursor-wait disabled:opacity-50 ${active ? "text-accent" : "text-ink-4 hover:text-ink-2"}`}>
                            {label} {value}
                          </button>
                        );
                      })}
                    </div>
                  </article>
                ))}
              </div>
            )}

            <form onSubmit={handleSubmit}>
              <div className="mb-2 text-[12px] font-semibold text-ink-3">先选择产业情绪</div>
              <div className="flex flex-wrap gap-1.5">
                {SENTIMENTS.map((option) => (
                  <button key={option} type="button" aria-pressed={sentiment === option} onClick={() => setSentiment(option)} className={`rounded-full border px-2.5 py-1 text-[11.5px] transition-colors ${sentiment === option ? "border-accent bg-accent-soft text-ink" : "border-line-strong text-ink-3 hover:border-ink-4"}`}>
                    {option}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <input value={content} onChange={(event) => setContent(event.target.value)} maxLength={200} placeholder="分享你的行业观点..." className="min-w-0 flex-1 border border-line-strong bg-bg px-3 py-2.5 text-[13px] text-ink placeholder:text-ink-4 focus:border-accent focus:outline-none" />
                <button type="submit" disabled={!content.trim() || busy || loading} className="shrink-0 rounded-control bg-hot px-4 py-2.5 text-[12px] font-medium text-[#231306] disabled:opacity-45">
                  {busy ? "提交中" : "发布"}
                </button>
              </div>
            </form>
            {error && <p role="alert" className="mt-2 text-[12px] text-hot">{error}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
