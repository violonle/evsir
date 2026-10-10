import { SITE } from "@evsir/industry/site";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { useChangelogSeen } from "../../lib/local-state";
import { SIDEBAR, tabIsActive, type NavItem } from "./nav";

/** True while the changelog has an entry newer than the one this reader last opened. */
export function useChangelogDot(latestVersion: string | null): boolean {
  const seen = useChangelogSeen();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !latestVersion) return false;
  return !seen || seen < latestVersion;
}

function SideLink({ item, dot }: { item: NavItem; dot: boolean }) {
  const { pathname, search } = useLocation();
  // Weekly and monthly reports belong to the daily report entry, as the phone tab bar has it.
  const isActive = tabIsActive(item, pathname, search);
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      prefetch="intent"
      aria-current={isActive ? "page" : undefined}
      className={`relative flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition ${
        isActive ? "bg-[var(--accent-soft)]" : "hover:bg-[var(--muted-soft)]"
      }`}
    >
      {isActive && <span aria-hidden="true" className="absolute top-2 left-0 h-6 w-px bg-[var(--accent)]" />}
      <span className={`flex h-4 w-4 shrink-0 items-center justify-center ${isActive ? "text-[var(--foreground)]" : "text-[var(--muted)]"}`}>
        <Icon size={16} />
      </span>
      <span className="text-[var(--foreground)]">{item.label}</span>
      {dot && item.changelog && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-hot" aria-label="有新的更新" />}
    </Link>
  );
}

export function Sidebar({ changelogVersion }: { changelogVersion: string | null }) {
  const dot = useChangelogDot(changelogVersion);
  const primaryItems = SIDEBAR.filter((section) => section.title !== "话题领域").flatMap((section) => section.items);
  const topics = SIDEBAR.find((section) => section.title === "话题领域");
  const topicItems = topics?.items ?? [];
  const TopicIcon = topics?.icon;

  return (
    <aside className="evsir-sidebar hidden min-h-screen w-[232px] shrink-0 border-r border-[var(--border)] bg-[var(--sidebar)] px-3 py-6 lg:flex lg:flex-col">
      <Link to="/" className="group block text-center" aria-label={`${SITE.name} 首页`}>
        <div className="editorial-headline text-6xl text-[var(--foreground)]">
          EVSir<span className="ml-1 font-sans text-xs tracking-normal text-[var(--muted)]">V2.0</span>
        </div>
        <p className="mx-auto mt-2 text-xs leading-5 text-[var(--muted)]" style={{ width: "180px" }}>
          {SITE.tagline}
        </p>
      </Link>

      <nav className="mt-9 space-y-1" aria-label="主导航">
        {primaryItems.map((item) => <SideLink key={item.to} item={item} dot={dot} />)}
      </nav>

      <div className="mt-8 border-t border-[var(--border)] pt-6">
        <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-[var(--muted)] uppercase">
          {TopicIcon && <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center"><TopicIcon size={14} /></span>}
          话题领域
        </div>
        <nav className="space-y-0.5" aria-label="话题领域">
          {topicItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                prefetch="intent"
                className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] text-[var(--muted)] transition hover:bg-[var(--muted-soft)] hover:text-[var(--foreground)]"
              >
                <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center text-[var(--muted)]">
                  <Icon size={14} />
                </span>
                <span className="text-[var(--foreground)]">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}
