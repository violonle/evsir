import { useEffect, useState } from "react";
import { Link } from "react-router";
import { buttonClass } from "../components/ui/Controls";
import { useReader } from "../lib/reader-context";
import { pageMeta } from "../lib/seo";

interface NewsletterSettings { newsletterStatus: "active" | "pending" | "unsubscribed"; }

export function meta() { return pageMeta({ title: "邮件订阅", path: "/settings/newsletter", noindex: true }); }

export default function NewsletterSettingsPage() {
  const { reader, csrf, loading: readerLoading } = useReader();
  const [status, setStatus] = useState<NewsletterSettings["newsletterStatus"]>("unsubscribed");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (readerLoading) return;
    if (!reader) { setLoading(false); return; }
    const controller = new AbortController();
    fetch("/api/member/settings", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("暂时无法读取订阅设置。");
        const data = await response.json() as NewsletterSettings;
        setStatus(data.newsletterStatus);
      })
      .catch((reason: unknown) => { if (!controller.signal.aborted) { setError(true); setMessage(reason instanceof Error ? reason.message : "暂时无法读取订阅设置。"); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reader, readerLoading]);

  async function setAccountStatus(next: NewsletterSettings["newsletterStatus"]) {
    if (!csrf) return;
    setSaving(true); setMessage(null); setError(false);
    try {
      const response = await fetch("/api/member/settings", { method: "PATCH", headers: { "Content-Type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ newsletterStatus: next }) });
      const data = await response.json() as { detail?: string; newsletterStatus?: NewsletterSettings["newsletterStatus"] };
      if (!response.ok) throw new Error(data.detail ?? "设置保存失败。");
      const savedStatus = data.newsletterStatus ?? next;
      setStatus(savedStatus);
      setMessage(savedStatus === "active" ? "邮件订阅已启用。" : savedStatus === "pending" ? "订阅申请已保存，等待邮件确认。" : "邮件订阅已暂停。");
    } catch (reason) { setError(true); setMessage(reason instanceof Error ? reason.message : "设置保存失败。"); }
    finally { setSaving(false); }
  }

  async function unsubscribeThisDevice() {
    setSaving(true); setMessage(null); setError(false);
    try {
      const response = await fetch("/api/newsletter/unsubscribe", { method: "POST" });
      const data = await response.json() as { detail?: string };
      if (!response.ok) throw new Error(data.detail ?? "当前设备没有可管理的订阅。");
      setStatus("unsubscribed");
      setMessage("当前设备记录的邮件订阅已退订。");
    } catch (reason) { setError(true); setMessage(reason instanceof Error ? reason.message : "退订失败。"); }
    finally { setSaving(false); }
  }

  return (
    <div className="mx-auto max-w-[760px] pb-12">
      <Link to="/settings" className="text-[12px] text-ink-3 hover:text-accent">← 返回个人中心</Link>
      <header className="mt-5 border-y border-line py-7">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-4">邮件简报</p>
        <h1 className="mt-2 text-[27px] font-semibold text-ink">管理邮件订阅</h1>
        <p className="mt-2 max-w-[620px] text-[13px] leading-6 text-ink-3">管理是否接收 电仕 EVSir 邮件简报。订阅记录保存在账户中；实际邮件投递需由运营方配置邮件服务。</p>
      </header>
      <section className="mt-5 rounded-card border border-line bg-surface p-5 sm:p-6">
        {readerLoading || loading ? <p className="text-[13px] text-ink-3">正在读取订阅状态…</p> : reader ? (
          <>
            <p className="text-[11px] font-semibold tracking-[0.08em] text-ink-4">{reader.email}</p>
            <h2 className="mt-2 text-[19px] font-medium text-ink">{status === "active" ? "已订阅" : status === "pending" ? "确认中" : "已暂停"}</h2>
            <p className="mt-1.5 text-[13px] text-ink-3">{status === "active" ? "该账户当前已订阅邮件简报。" : status === "pending" ? "订阅申请已保存，可能需要通过邮件确认。" : "该账户当前不接收邮件简报。"}</p>
            <button type="button" disabled={saving} onClick={() => setAccountStatus(status === "unsubscribed" ? "active" : "unsubscribed")} className={`${buttonClass(status === "unsubscribed" ? "primary" : "secondary")} mt-4 disabled:opacity-60`}>
              {saving ? "保存中…" : status === "unsubscribed" ? "启用订阅" : "暂停订阅"}
            </button>
          </>
        ) : (
          <>
            <h2 className="text-[17px] font-medium text-ink">在当前设备管理订阅</h2>
            <p className="mt-1.5 text-[13px] leading-6 text-ink-3">如果你刚才在页脚提交过邮箱，可在这里退订。注册账户后，也可以在不同设备管理订阅偏好。</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={saving} onClick={unsubscribeThisDevice} className={`${buttonClass("secondary")} disabled:opacity-60`}>{saving ? "处理中…" : "退订当前设备邮箱"}</button>
              <Link to="/sign-in?return=%2Fsettings%2Fnewsletter" className={buttonClass("primary")}>登录账户</Link>
            </div>
          </>
        )}
        {message && <p role={error ? "alert" : "status"} className={`mt-4 text-[12.5px] ${error ? "text-hot" : "text-accent"}`}>{message}</p>}
      </section>
    </div>
  );
}
