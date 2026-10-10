import { useState, type FormEvent } from "react";

export function NewsletterSubscribe() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage(null); setError(false);
    try {
      const response = await fetch("/api/newsletter/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json() as { detail?: string; alreadySubscribed?: boolean; status?: "pending" | "active" | "unsubscribed"; deliveryConfigured?: boolean };
      if (!response.ok) throw new Error(data.detail ?? "订阅未能保存，请稍后重试。");
      setMessage(data.alreadySubscribed ? "这个邮箱已经订阅。" : data.status === "active" ? "邮件订阅已启用。可在当前设备管理退订。" : data.deliveryConfigured ? "订阅申请已提交，请按邮件提示完成确认。" : "订阅申请已保存；邮件服务尚未配置，暂不会投递简报。可在当前设备管理退订。");
      setEmail("");
    } catch (reason) {
      setError(true);
      setMessage(reason instanceof Error ? reason.message : "订阅未能保存，请稍后重试。");
    } finally { setBusy(false); }
  }

  return (
    <section className="mt-5 border-t border-line-soft pt-4" aria-label="邮件订阅">
      <div className="text-[11px] text-ink-3">邮件简报</div>
      <form onSubmit={submit} className="mt-2 flex max-w-[420px] gap-2">
        <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} placeholder="输入邮箱，订阅邮件简报" aria-label="订阅邮箱" className="min-w-0 flex-1 rounded-control border border-line bg-bg px-3 py-2 text-[12px] text-ink outline-none placeholder:text-ink-4 focus:border-accent" />
        <button type="submit" disabled={busy} className="rounded-control bg-ink px-3 py-2 text-[12px] font-medium text-bg transition-colors hover:opacity-85 disabled:opacity-60 dark:bg-surface dark:text-ink dark:hover:bg-surface-2">{busy ? "提交中…" : "订阅"}</button>
      </form>
      {message && <p role={error ? "alert" : "status"} className={`mt-2 text-[11px] ${error ? "text-hot" : "text-ink-4"}`}>{message}</p>}
    </section>
  );
}
