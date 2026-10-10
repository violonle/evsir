import { useCallback, useEffect, useState } from "react";
import { useReader } from "../../lib/reader-context";

interface VoteOption { id: string; title: string; voteCount: number; sortOrder: number; percentage: number }
interface VoteState { options: VoteOption[]; userVote: string | null; canChange: boolean; total: number }

function getAnonymousKey() {
  let key = localStorage.getItem("evsir_trend_user");
  if (!key) {
    key = `anon-${window.crypto.randomUUID()}`;
    localStorage.setItem("evsir_trend_user", key);
  }
  return key;
}

export function TrendVote({ signalId }: { signalId: string }) {
  const { reader, csrf, loading: readerLoading } = useReader();
  const [userKey, setUserKey] = useState("");
  const [state, setState] = useState<VoteState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (readerLoading) return;
    setUserKey(reader ? String(reader.id) : getAnonymousKey());
  }, [reader, readerLoading]);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!userKey) return;
    setLoading(true);
    try {
      const response = await fetch(`/api/site/items/${encodeURIComponent(signalId)}/trend-vote`, {
        headers: { "x-user-key": userKey }, cache: "no-store", signal,
      });
      const data = await response.json() as VoteState & { detail?: string };
      if (!response.ok) throw new Error(data.detail ?? "加载趋势判断失败。");
      setState(data);
      setError("");
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "加载趋势判断失败。");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [signalId, userKey]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  const vote = async (optionId: string) => {
    if (!userKey || busy || (state?.userVote && !state.canChange && state.userVote !== optionId)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/opinions/trend-vote", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-user-key": userKey,
          ...(reader && csrf ? { "x-csrf-token": csrf } : {}),
        },
        body: JSON.stringify({ signalId, optionId }),
      });
      const data = await response.json() as VoteState & { success?: boolean; maxChangesReached?: boolean; detail?: string };
      if (!response.ok) throw new Error(data.maxChangesReached ? "投票修改次数已达上限。" : data.detail ?? "提交投票失败。");
      setState({ options: data.options, userVote: data.userVote, canChange: data.canChange, total: data.total });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交投票失败。");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  if (loading || !state || state.options.length === 0) return error ? <p role="status" className="mt-3 text-[12px] text-ink-4">{error}</p> : null;

  return (
    <section className="mt-5 border border-line bg-bg-sunk p-4 sm:p-5" aria-label="趋势判断">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <div>
          <h3 className="text-[12px] font-semibold tracking-[0.1em] text-ink-3">趋势判断</h3>
          <p className="mt-1 text-[11.5px] text-ink-4">{state.userVote ? `已有 ${state.total} 人参与` : "你更认同哪种判断？"}</p>
        </div>
        {state.userVote && <span className="text-[11px] text-ink-4">最多可修改 3 次</span>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {state.options.map((option) => {
          const selected = state.userVote === option.id;
          const disabled = busy || (!!state.userVote && !state.canChange && !selected);
          return (
            <button key={option.id} type="button" onClick={() => void vote(option.id)} disabled={disabled} aria-pressed={selected}
              className={`relative overflow-hidden border px-3 py-2.5 text-left text-[13px] transition-colors disabled:cursor-default ${selected ? "border-accent bg-accent-soft text-ink" : "border-line bg-bg text-ink-2 hover:border-accent/70"}`}>
              {state.userVote && <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-accent/10" style={{ width: `${option.percentage}%` }} />}
              <span className="relative flex items-center justify-between gap-3"><span>{option.title}</span>{state.userVote && <span className="mono shrink-0 text-[11px] text-ink-4">{option.percentage}%</span>}</span>
            </button>
          );
        })}
      </div>
      {error && <p role="status" className="mt-2 text-[11.5px] text-hot">{error}</p>}
    </section>
  );
}
