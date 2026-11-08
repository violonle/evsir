import type { ReactNode } from "react";
import { Link } from "react-router";
import { IconChevronRight } from "../icons";

/** Shared right-rail frame: a quiet vertical rule and the homepage's generous inset. */
export function RightRail({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <aside className={`min-w-0 lg:border-l lg:border-line lg:pl-6 2xl:pl-8 ${className}`}>{children}</aside>;
}

/**
 * The reading template, one of the site's two page widths (the other is the full-width feeds and
 * boards): a main column and an aside (300px, 340px on wide screens) in a container that fills a 16:9
 * screen and centres on wider ones (--page-max-reading); long text keeps its own reading measure
 * inside the main column. By default the aside follows on phones and becomes a second column at lg;
 * pages can delay it to xl when they should retain the full main measure at narrower desktop widths.
 * The footer closes the whole frame.
 */
export function ReadingLayout({ children, aside, footer, className = "", asideClassName = "", asideBreakpoint = "lg", asideWidth = "standard" }: { children: ReactNode; aside?: ReactNode; footer?: ReactNode; className?: string; asideClassName?: string; asideBreakpoint?: "lg" | "xl"; asideWidth?: "standard" | "homepage" }) {
  const columns = asideBreakpoint === "xl"
    ? asideWidth === "homepage"
      ? "xl:grid-cols-[minmax(0,1fr)_300px] xl:gap-8 2xl:grid-cols-[minmax(0,1fr)_340px]"
      : "xl:grid-cols-[minmax(0,1fr)_300px] xl:gap-10 2xl:grid-cols-[minmax(0,1fr)_340px]"
    : "lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-10 2xl:grid-cols-[minmax(0,1fr)_340px]";
  const railLayout = asideBreakpoint === "xl"
    ? "hidden space-y-7 xl:sticky xl:top-6 xl:block xl:self-start"
    : "space-y-7 lg:sticky lg:top-6 lg:self-start";
  return (
    <div className={`mx-auto grid max-w-[var(--page-max-reading)] gap-8 pb-14 pt-5 lg:pt-0 ${columns} ${className}`}>
      <div className="min-w-0">{children}</div>
      {aside && <RightRail className={`${railLayout} ${asideClassName}`}>{aside}</RightRail>}
      {footer && <div className="min-w-0 lg:col-span-2">{footer}</div>}
    </div>
  );
}

/** Full homepage-width workspace with supporting information below the primary content. */
export function WideLayout({ children, aside, className = "", asideClassName = "" }: { children: ReactNode; aside?: ReactNode; className?: string; asideClassName?: string }) {
  return (
    <div className={`mx-auto grid w-full max-w-[var(--page-max-wide)] grid-cols-1 gap-8 pb-14 pt-5 lg:pt-0 ${className}`}>
      <div className="min-w-0">{children}</div>
      {aside && <aside className={`min-w-0 border-t border-line pt-6 ${asideClassName}`}>{aside}</aside>}
    </div>
  );
}

/**
 * Long reads (articles, terms, privacy): no sheet, the text sits on the page in a column of at most
 * 760px, the width Chinese magazines and news sites use (680–730px at 16–17px, about 42 characters a
 * line). From 2xl a rail on each side (the piece's facts left, notes right) keeps the page filling a
 * 16:9 screen with the column in the middle; from lg only the right rail shows, beside the centred
 * column; phones read one column. `railTop` clears a sticky top bar.
 */
export function ArticleLayout({ children, left, right, railTop = "top-6" }: { children: ReactNode; left?: ReactNode; right?: ReactNode; railTop?: string }) {
  return (
    <div className="mx-auto grid max-w-[var(--page-max-reading)] grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-x-12 2xl:grid-cols-[minmax(200px,1fr)_minmax(0,760px)_minmax(200px,1fr)] 2xl:gap-x-12">
      <aside className="hidden 2xl:block">
        <div className={`sticky ${railTop} max-w-[260px] space-y-8`}>{left}</div>
      </aside>
      <div className="min-w-0">
        <div className="mx-auto max-w-[760px]">{children}</div>
      </div>
      <RightRail className="hidden lg:block">
        <div className={`sticky ${railTop} ml-auto max-w-[260px] space-y-7`}>{right}</div>
      </RightRail>
    </div>
  );
}

/** A titled block in a reading rail: the homepage's header rule and plain content below it. */
export function RailSection({ title, children, className = "" }: { title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      <h2 className="border-b border-line pb-2 text-[14px] font-semibold text-ink">{title}</h2>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

/** A plain homepage-style section in a right rail, optionally with a quiet value at the right. */
export function RightRailSection({ title, right, children, className = "", quiet = false }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string; quiet?: boolean }) {
  return (
    <section className={className}>
      <div className={`flex items-baseline justify-between gap-3 ${quiet ? "" : "border-b border-line pb-2"}`}>
        <h2 className="text-[14px] font-semibold text-ink">{title}</h2>
        {typeof right === "string" || typeof right === "number" ? <span className="num text-[11.5px] text-ink-4">{right}</span> : right}
      </div>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

/** "完整榜单 →" style link used in card headers. */
export function MoreLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="inline-flex items-center gap-0.5 whitespace-nowrap text-[12px] font-semibold text-accent hover:text-accent-ink">
      {children}
      <IconChevronRight size={13} />
    </Link>
  );
}

/** Quiet empty / unavailable state inside a card or list. */
export function EmptyState({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="text-[15px] font-semibold text-ink-2">{title}</div>
      {children && <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-ink-4">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
