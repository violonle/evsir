import { Link, useLocation } from "react-router";
import { useEffect, useRef } from "react";
import { IconBookmark, IconUsers } from "../icons";
import { useReader } from "../../lib/reader-context";

export function ReaderMenu() {
  const { reader, csrf, loading, refresh } = useReader();
  const { pathname, search } = useLocation();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (menu.current) menu.current.open = false; }, [pathname, search]);
  if (loading) return <span aria-hidden="true" className="size-8" />;
  if (!reader) {
    const returnTo = encodeURIComponent(`${pathname}${search}`);
    return (
      <Link to={`/sign-in?return=${returnTo}`} className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-[12px] text-ink-3 transition-colors hover:bg-bg-sunk hover:text-ink" aria-label="登录">
        <IconUsers size={16} /><span className="hidden sm:inline">登录</span>
      </Link>
    );
  }

  return (
    <details ref={menu} className="relative">
      <summary className="flex h-8 max-w-8 cursor-pointer list-none items-center gap-1.5 rounded-control px-2 text-[12px] text-ink-3 transition-colors hover:bg-bg-sunk hover:text-ink sm:max-w-36">
        <IconUsers size={16} />
        <span className="hidden truncate sm:inline">{reader.displayName || reader.email}</span>
      </summary>
      <div className="absolute right-0 top-9 z-50 min-w-40 rounded-card border border-line bg-surface p-1.5 shadow-lg">
        <Link to="/settings" onClick={() => { if (menu.current) menu.current.open = false; }} className="block rounded-control px-3 py-2 text-[13px] text-ink-2 hover:bg-bg-sunk">个人中心</Link>
        <Link to="/bookmarks" onClick={() => { if (menu.current) menu.current.open = false; }} className="flex items-center gap-2 rounded-control px-3 py-2 text-[13px] text-ink-2 hover:bg-bg-sunk"><IconBookmark size={15} />收藏</Link>
        <Link to="/pricing" onClick={() => { if (menu.current) menu.current.open = false; }} className="block rounded-control px-3 py-2 text-[13px] text-ink-2 hover:bg-bg-sunk">会员方案 · {reader.plan === "premium" ? "高级" : "免费"}</Link>
        <Link to="/settings/newsletter" onClick={() => { if (menu.current) menu.current.open = false; }} className="block rounded-control px-3 py-2 text-[13px] text-ink-2 hover:bg-bg-sunk">邮件订阅</Link>
        <button
          type="button"
          className="w-full rounded-control px-3 py-2 text-left text-[13px] text-ink-2 hover:bg-bg-sunk"
          onClick={async () => {
            if (!csrf) return;
            const response = await fetch("/api/auth/logout", { method: "POST", headers: { "x-csrf-token": csrf } });
            if (response.ok) await refresh();
          }}
        >退出登录</button>
      </div>
    </details>
  );
}
