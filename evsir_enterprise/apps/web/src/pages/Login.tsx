import { useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../lib/api";

/* B 端独立登录 / 注册（自有账号体系，与 C 端隔离） */

export default function Login() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) { setError("请输入邮箱和密码"); return; }
    if (mode === "register" && password.length < 6) { setError("密码至少 6 位"); return; }
    setLoading(true);
    setError("");
    const res = mode === "login"
      ? await api.login(email.trim(), password)
      : await api.register(email.trim(), password, displayName.trim() || undefined);
    setLoading(false);
    if (res) {
      window.dispatchEvent(new Event("auth-changed"));
      navigate("/", { replace: true });
    } else {
      setError(mode === "login" ? "邮箱或密码错误" : "注册失败，该邮箱可能已注册");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg px-4">
      <div className="card w-full max-w-sm p-8">
        <div className="editorial-headline text-[24px] mb-1">
          EVSir <span className="text-accent">Enterprise</span>
        </div>
        <p className="text-[12.5px] text-ink-4 mb-6">企业情报平台 · 独立账号体系</p>

        <div className="flex gap-2 mb-6">
          <button onClick={() => setMode("login")} className={`cat-tab ${mode === "login" ? "active" : ""}`}>登录</button>
          <button onClick={() => setMode("register")} className={`cat-tab ${mode === "register" ? "active" : ""}`}>注册</button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === "register" && (
            <div>
              <label className="text-[13px] font-semibold block mb-1.5">姓名 <span className="text-ink-4 font-normal">（可选）</span></label>
              <input
                value={displayName} onChange={(e) => setDisplayName(e.target.value)}
                placeholder="张三" className="field" autoComplete="name"
              />
            </div>
          )}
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
              placeholder="••••••••" className="field" autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </div>
          {error && <p className="text-[12.5px] text-hot">{error}</p>}
          <button type="submit" disabled={loading} className="btn-primary w-full !py-2.5">
            {loading ? "处理中…" : mode === "login" ? "登录" : "注册并登录"}
          </button>
        </form>
      </div>
    </div>
  );
}
