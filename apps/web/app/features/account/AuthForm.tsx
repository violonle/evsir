import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { CATEGORIES } from "@evsir/industry/taxonomy";
import { BrandLogo } from "../../components/Logo";

interface AuthFormProps {
  type: "signin" | "signup";
}

const interestOptions = CATEGORIES.map(({ key, label }) => ({ value: key, label }));

function safeReturnTo(value: string | null): string {
  if (!value) return "/";
  try {
    const target = new URL(value, "https://evsir.local");
    if (target.origin !== "https://evsir.local") return "/";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/";
  }
}

export function AuthForm({ type }: AuthFormProps) {
  const [searchParams] = useSearchParams();
  const returnTo = safeReturnTo(searchParams.get("return"));
  const encodedReturnTo = encodeURIComponent(returnTo);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profile, setProfile] = useState({ chineseId: "", city: "", industry: "", position: "", interests: [] as string[] });

  async function handleEmailAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(type === "signin" ? "/api/auth/login" : "/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || "操作失败");
      if (type === "signin") {
        window.location.href = "/";
        return;
      }
      setRegistered(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "操作失败");
    } finally {
      setLoading(false);
    }
  }

  function toggleInterest(value: string) {
    setProfile((current) => ({
      ...current,
      interests: current.interests.includes(value)
        ? current.interests.filter((item) => item !== value)
        : [...current.interests, value],
    }));
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || "资料保存失败");
      window.location.href = "/";
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "资料保存失败");
    } finally {
      setProfileLoading(false);
    }
  }

  if (registered) {
    return (
      <div className="auth-form w-full max-w-md">
        <Link to={returnTo} className="auth-form__back">← 返回上一页</Link>
        <div className="mb-12">
          <Link to="/" className="inline-flex text-[var(--foreground)]"><BrandLogo className="w-[160px]" /></Link>
        </div>
        <div className="rounded-panel bg-[var(--muted-soft)] p-8">
          <h2 className="text-xs font-semibold tracking-[0.16em] text-[var(--muted)] uppercase">注册成功</h2>
          <p className="mt-4 text-sm leading-6 text-[var(--foreground)]">账号已创建。你可以继续完善资料，也可以暂时跳过直接使用。</p>
          {!showProfile ? (
            <div className="mt-8 flex items-center gap-4">
              <button type="button" onClick={() => setShowProfile(true)} className="rounded-control bg-hot px-5 py-2.5 text-sm font-medium text-[#231306] transition hover:opacity-90">完善资料</button>
              <Link to="/" className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]">暂时跳过</Link>
            </div>
          ) : (
            <form onSubmit={saveProfile} className="mt-8 space-y-5">
              <ProfileInput label="中文 ID" value={profile.chineseId} onChange={(value) => setProfile((current) => ({ ...current, chineseId: value }))} />
              <ProfileInput label="所在城市" value={profile.city} onChange={(value) => setProfile((current) => ({ ...current, city: value }))} />
              <ProfileInput label="行业" value={profile.industry} onChange={(value) => setProfile((current) => ({ ...current, industry: value }))} />
              <ProfileInput label="职位" value={profile.position} onChange={(value) => setProfile((current) => ({ ...current, position: value }))} />
              <div>
                <div className="mb-2 text-xs font-medium tracking-[0.08em] text-[var(--muted)] uppercase">关注的领域</div>
                <div className="flex flex-wrap gap-2">
                  {interestOptions.map((option) => {
                    const active = profile.interests.includes(option.value);
                    return (
                      <button key={option.value} type="button" onClick={() => toggleInterest(option.value)} className={`rounded-control border px-3 py-1.5 text-xs transition ${active ? "border-hot bg-hot text-[#231306]" : "border-[var(--border)] text-[var(--muted)] hover:border-[var(--border-strong)]"}`}>
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              {error && <p role="alert" className="text-sm text-[var(--risk)]">{error}</p>}
              <div className="flex items-center gap-4">
                <button type="submit" disabled={profileLoading} className="rounded-control bg-hot px-5 py-2.5 text-sm font-medium text-[#231306] transition hover:opacity-90 disabled:opacity-50">{profileLoading ? "保存中..." : "保存资料"}</button>
                <Link to="/" className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]">暂时跳过</Link>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="auth-form w-full max-w-md">
      <Link to={returnTo} className="auth-form__back">← 返回上一页</Link>
      <div className="mb-12">
        <Link to="/" className="inline-flex text-[var(--foreground)]"><BrandLogo className="w-[160px]" /></Link>
      </div>
      <h1 className="mb-2 text-sm font-semibold tracking-[0.16em] text-[var(--muted)] uppercase">{type === "signin" ? "登录" : "创建账户"}</h1>
      <p className="mb-8 text-sm text-[var(--muted)]">{type === "signin" ? "欢迎回来。请输入邮箱和密码继续使用。" : "开始探索电动汽车与前沿科技趋势。"}</p>
      <form onSubmit={handleEmailAuth} className="space-y-5">
        <div>
          <label htmlFor="email" className="mb-1.5 block text-xs font-medium tracking-[0.08em] text-[var(--muted)] uppercase">邮箱</label>
          <input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required className="w-full rounded-control border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] focus:outline-none" placeholder="you@example.com" />
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-xs font-medium tracking-[0.08em] text-[var(--muted)] uppercase">密码</label>
          <input id="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={6} className="w-full rounded-control border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] focus:outline-none" placeholder="至少 6 个字符" />
        </div>
        {error && <p role="alert" className="text-sm text-[var(--risk)]">{error}</p>}
        <button type="submit" disabled={loading} className="w-full rounded-control bg-[var(--accent)] px-4 py-3 text-sm font-medium text-white dark:text-[#101722] transition hover:opacity-90 disabled:opacity-50">{loading ? "处理中..." : type === "signin" ? "登录" : "创建账户"}</button>
      </form>
      <p className="mt-8 text-center text-xs text-[var(--muted)]">
        {type === "signin" ? <>还没有账户？{" "}<Link to={`/sign-up?return=${encodedReturnTo}`} className="text-[var(--link)] hover:underline">创建一个</Link></> : <>已有账户？{" "}<Link to={`/sign-in?return=${encodedReturnTo}`} className="text-[var(--link)] hover:underline">登录</Link></>}
      </p>
    </div>
  );
}

function ProfileInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium tracking-[0.08em] text-[var(--muted)] uppercase">{label}</label>
      <input value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded-control border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] focus:outline-none" />
    </div>
  );
}
