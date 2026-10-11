import { useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../lib/api";

/* B 端登录：复用 C 端 reader 账号体系（/api/auth/*） */

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) { setError("请输入邮箱和密码"); return; }
    setLoading(true);
    setError("");
    const res = await api.login(email.trim(), password);
    setLoading(false);
    if (res) {
      window.dispatchEvent(new Event("auth-changed"));
      navigate("/", { replace: true });
    } else {
      setError("邮箱或密码错误");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg px-4">
      <div className="card w-full max-w-sm p-8">
        <div className="editorial-headline text-[24px] mb-1">
          EVSir <span className="text-accent">Enterprise</span>
        </div>
        <p className="text-[12.5px] text-ink-4 mb-6">企业情报平台 · 登录后解锁全部功能</p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-[13px] font-semibold block mb-1.5">邮箱</label>
            <input
              type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com" className="field" autoComplete="email"
            />
          </div>
          <div>
            <label className="text-[13px] font-semibold block mb-1.5">密码</label>
            <input
              type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••" className="field" autoComplete="current-password"
            />
          </div>
          {error && <p className="text-[12.5px] text-hot">{error}</p>}
          <button type="submit" disabled={loading} className="btn-primary w-full !py-2.5">
            {loading ? "登录中…" : "登录"}
          </button>
        </form>
        <p className="text-[11.5px] text-ink-4 mt-5 text-center">
          与 C 端主站共用账号体系
        </p>
      </div>
    </div>
  );
}
