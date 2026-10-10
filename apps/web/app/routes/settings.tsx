import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { CATEGORIES } from "@evsir/industry/taxonomy";
import { buttonClass } from "../components/ui/Controls";
import { RightRail, RightRailSection } from "../components/ui/Page";
import { useReader } from "../lib/reader-context";
import { pageMeta } from "../lib/seo";

interface SettingsData {
  reader: { email: string; displayName: string | null; city: string | null; industry: string | null; position: string | null };
  membership: { plan: "free" | "premium"; source: "free" | "manual" | "paddle"; expiresAt: string | null; subscriptionStatus: string | null; billingInterval: string | null };
  interests: string[];
  newsletterStatus: "active" | "pending" | "unsubscribed";
}

export function meta() { return pageMeta({ title: "个人中心与设置", path: "/settings", noindex: true }); }

export default function SettingsPage() {
  const { reader, csrf, refresh, loading: readerLoading } = useReader();
  const [data, setData] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);

  useEffect(() => {
    if (readerLoading) return;
    if (!reader) { setLoading(false); return; }
    const controller = new AbortController();
    fetch("/api/member/settings", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("账户设置暂时无法加载。");
        setData(await response.json() as SettingsData);
      })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "账户设置暂时无法加载。"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reader, readerLoading]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || !csrf) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      const response = await fetch("/api/member/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({
          displayName: data.reader.displayName,
          city: data.reader.city,
          industry: data.reader.industry,
          position: data.reader.position,
          interests: data.interests,
        }),
      });
      const result = await response.json() as { detail?: string };
      if (!response.ok) throw new Error(result.detail ?? "保存失败。");
      await refresh();
      setMessage("设置已保存。");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存失败。");
    } finally { setSaving(false); }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csrf) return;
    if (newPassword !== confirmPassword) { setPasswordMessage("两次输入的新密码不一致。"); return; }
    setPasswordBusy(true); setPasswordMessage(null);
    try {
      const response = await fetch("/api/member/password", { method: "POST", headers: { "Content-Type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ currentPassword, newPassword }) });
      const result = await response.json() as { detail?: string };
      if (!response.ok) throw new Error(result.detail ?? "密码修改失败。");
      await refresh();
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
      setPasswordMessage("密码已更新，其他登录会话已退出。");
    } catch (reason) { setPasswordMessage(reason instanceof Error ? reason.message : "密码修改失败。"); }
    finally { setPasswordBusy(false); }
  }

  const field = "mt-1.5 w-full rounded-control border border-line bg-bg px-3 py-2.5 text-[13px] text-ink outline-none focus:border-accent";
  if (readerLoading || loading) return <div className="mx-auto max-w-[760px] py-14 text-[13px] text-ink-3">正在加载账户…</div>;
  if (!reader) return (
    <section className="mx-auto my-10 max-w-[620px] rounded-card border border-line bg-surface p-6 text-center">
      <h1 className="text-[22px] font-semibold text-ink">个人中心与设置</h1>
      <p className="mt-2 text-[13px] text-ink-3">登录后可管理账户资料、关注领域、收藏和邮件订阅。</p>
      <div className="mt-5 flex justify-center gap-2"><Link to="/sign-in?return=%2Fsettings" className={buttonClass("primary")}>登录</Link><Link to="/sign-up?return=%2Fsettings" className={buttonClass("secondary")}>创建账户</Link></div>
    </section>
  );

  if (!data) return <p role="alert" className="py-8 text-[13px] text-hot">{error ?? "账户设置暂时无法加载。"}</p>;
  return (
    <div className="mx-auto max-w-[var(--page-max-reading)] pb-12">
      <header className="border-b border-line pb-5 pt-4 lg:pt-1">
        <p className="text-[11px] text-ink-4">账户</p>
        <h1 className="mt-1 text-[24px] font-semibold text-ink">个人中心与设置</h1>
        <p className="mt-1.5 text-[13px] text-ink-3">管理账号资料、感兴趣的汽车领域和邮件简报。</p>
      </header>
      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_240px]">
        <form onSubmit={save} className="rounded-card border border-line bg-surface p-4 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-[12px] text-ink-3 sm:col-span-2">登录邮箱<input value={data.reader.email} readOnly className={`${field} bg-bg-sunk text-ink-3`} /></label>
            <label className="text-[12px] text-ink-3">显示名称<input value={data.reader.displayName ?? ""} onChange={(event) => setData({ ...data, reader: { ...data.reader, displayName: event.target.value } })} maxLength={80} className={field} /></label>
            <label className="text-[12px] text-ink-3">所在城市<input value={data.reader.city ?? ""} onChange={(event) => setData({ ...data, reader: { ...data.reader, city: event.target.value } })} maxLength={80} className={field} /></label>
            <label className="text-[12px] text-ink-3">行业<input value={data.reader.industry ?? ""} onChange={(event) => setData({ ...data, reader: { ...data.reader, industry: event.target.value } })} maxLength={80} className={field} /></label>
            <label className="text-[12px] text-ink-3">职位<input value={data.reader.position ?? ""} onChange={(event) => setData({ ...data, reader: { ...data.reader, position: event.target.value } })} maxLength={80} className={field} /></label>
          </div>
          <fieldset className="mt-6 border-t border-line-soft pt-4">
            <legend className="text-[12px] font-medium text-ink-2">关注领域</legend>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {CATEGORIES.map((category) => {
                const checked = data.interests.includes(category.key);
                return <label key={category.key} className="flex cursor-pointer items-center gap-2 rounded-control border border-line-soft px-3 py-2.5 text-[12.5px] text-ink-2 hover:bg-bg-sunk">
                  <input type="checkbox" checked={checked} onChange={(event) => setData({ ...data, interests: event.target.checked ? [...data.interests, category.key] : data.interests.filter((key) => key !== category.key) })} className="accent-[var(--accent)]" />{category.label}
                </label>;
              })}
            </div>
          </fieldset>
          {error && <p role="alert" className="mt-4 text-[12px] text-hot">{error}</p>}
          {message && <p role="status" className="mt-4 text-[12px] text-accent">{message}</p>}
          <button type="submit" disabled={saving} className={`${buttonClass("primary")} mt-5 disabled:opacity-60`}>{saving ? "保存中…" : "保存设置"}</button>
        </form>
        <RightRail className="space-y-7 lg:pl-6">
          <RightRailSection title="我的内容">
            <div className="flex flex-col text-[12.5px] text-ink-2">
              <Link to="/bookmarks" className="border-b border-line-soft py-2 transition-colors hover:text-accent">收藏的情报 →</Link>
              <Link to="/watchlists" className="border-b border-line-soft py-2 transition-colors hover:text-accent">观察清单 →</Link>
            </div>
          </RightRailSection>
          <RightRailSection title="会员权益">
            <p className="mt-1.5 text-[12px] text-ink-3">当前方案：{data.membership.plan === "premium" ? "高级会员" : "免费"}</p>
            {data.membership.plan === "premium" && <p className="mt-1 text-[11px] text-ink-4">{data.membership.source === "manual" ? "后台授予" : data.membership.billingInterval === "year" ? "年付订阅" : "月付订阅"}{data.membership.expiresAt ? ` · 至 ${new Date(data.membership.expiresAt).toLocaleDateString("zh-CN")}` : ""}</p>}
            <Link to="/pricing" className="mt-2 inline-block text-[12px] text-accent hover:text-accent-ink">查看会员方案 →</Link>
          </RightRailSection>
          <RightRailSection title="邮件订阅">
            <p className="mt-1.5 text-[12px] text-ink-3">{data.newsletterStatus === "active" ? "当前邮箱已订阅。" : data.newsletterStatus === "pending" ? "订阅申请等待确认或邮件服务接入。" : "当前邮箱尚未订阅。"}</p>
            <Link to="/settings/newsletter" className="mt-2 inline-block text-[12px] text-accent hover:text-accent-ink">管理邮件订阅 →</Link>
          </RightRailSection>
        </RightRail>
      </div>
      <form onSubmit={changePassword} className="mt-4 max-w-[760px] rounded-card border border-line bg-surface p-4 sm:p-5">
        <h2 className="text-[14px] font-semibold text-ink">修改密码</h2>
        <p className="mt-1 text-[12px] text-ink-3">密码更新后，其他已登录设备会退出。</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-[12px] text-ink-3">当前密码<input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required autoComplete="current-password" className={field} /></label>
          <label className="text-[12px] text-ink-3">新密码<input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required minLength={6} maxLength={128} autoComplete="new-password" className={field} /></label>
          <label className="text-[12px] text-ink-3">确认新密码<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={6} maxLength={128} autoComplete="new-password" className={field} /></label>
        </div>
        {passwordMessage && <p role="status" className="mt-3 text-[12px] text-ink-3">{passwordMessage}</p>}
        <button type="submit" disabled={passwordBusy} className={`${buttonClass("secondary")} mt-4 disabled:opacity-60`}>{passwordBusy ? "更新中…" : "更新密码"}</button>
      </form>
    </div>
  );
}
