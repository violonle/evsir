import { useEffect, useState } from "react";
import { api, type ApiMeUser } from "../lib/api";

/* 资料管理：修改昵称、密码及其他资料 */

export default function Profile() {
  const [me, setMe] = useState<ApiMeUser | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.me().then((d) => {
      if (d?.user) {
        setMe(d.user);
        setDisplayName(d.user.displayName ?? "");
      }
    });
  }, []);

  const saveName = async () => {
    setErr(""); setMsg(""); setSaving(true);
    const res = await api.updateProfile({ displayName });
    setSaving(false);
    if (res) {
      setMsg("昵称已更新");
      window.dispatchEvent(new Event("auth-changed"));
      setMe((m) => (m ? { ...m, displayName: displayName || null } : m));
    } else {
      setErr("更新失败，请重试");
    }
  };

  const savePassword = async () => {
    setErr(""); setMsg("");
    if (!currentPassword || !newPassword) { setErr("请填写当前密码和新密码"); return; }
    if (newPassword.length < 6) { setErr("新密码至少 6 位"); return; }
    if (newPassword !== confirmPassword) { setErr("两次输入的新密码不一致"); return; }
    setSaving(true);
    const res = await api.updateProfile({ currentPassword, newPassword });
    setSaving(false);
    if (res) {
      setMsg("密码已更新");
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
    } else {
      setErr("密码更新失败，请检查当前密码是否正确");
    }
  };

  if (!me) {
    return <div className="card p-10 text-center text-[13px] text-ink-4">请先登录</div>;
  }

  return (
    <div className="max-w-xl">
      <div className="editorial-headline text-[22px] mb-6">资料管理</div>

      {msg && <p className="text-[13px] text-ok-ink mb-4">{msg}</p>}
      {err && <p className="text-[13px] text-hot mb-4">{err}</p>}

      <section className="card p-6 mb-6">
        <h3 className="section-title !text-[15px] mb-4">基本资料</h3>
        <div className="space-y-4">
          <div>
            <label className="text-[12px] text-ink-4 block mb-1">邮箱（登录账号，不可修改）</label>
            <div className="text-[14px] font-medium">{me.email}</div>
          </div>
          <div>
            <label className="text-[13px] font-semibold block mb-1.5">昵称</label>
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="设置你的昵称" className="field" />
          </div>
          {me.org && (
            <div>
              <label className="text-[12px] text-ink-4 block mb-1">所属企业</label>
              <div className="text-[14px] font-medium">{me.org.name} <span className="text-[12px] text-ink-4">· {{ owner: "所有者", admin: "管理员", member: "成员", viewer: "访客" }[me.org.role] ?? me.org.role}</span></div>
            </div>
          )}
          <button onClick={saveName} disabled={saving} className="btn-primary !text-[13px]">
            {saving ? "保存中…" : "保存昵称"}
          </button>
        </div>
      </section>

      <section className="card p-6">
        <h3 className="section-title !text-[15px] mb-4">修改密码</h3>
        <div className="space-y-4">
          <div>
            <label className="text-[13px] font-semibold block mb-1.5">当前密码</label>
            <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="field" autoComplete="current-password" />
          </div>
          <div>
            <label className="text-[13px] font-semibold block mb-1.5">新密码</label>
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="至少 6 位" className="field" autoComplete="new-password" />
          </div>
          <div>
            <label className="text-[13px] font-semibold block mb-1.5">确认新密码</label>
            <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="field" autoComplete="new-password" />
          </div>
          <button onClick={savePassword} disabled={saving} className="btn-primary !text-[13px]">
            {saving ? "保存中…" : "更新密码"}
          </button>
        </div>
      </section>
    </div>
  );
}
