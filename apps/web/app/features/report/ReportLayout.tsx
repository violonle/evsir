import { useState, type MouseEvent, type ReactNode } from "react";
import { useReader } from "../../lib/reader-context";
import { PremiumAccessDialog } from "../membership/PremiumAccessDialog";
import type { ReportNavigationEntry, ReportKind } from "@evsir/contracts/site";
import { ReportArchive, ReportPhoneNav } from "./ReportNav";

/**
 * Report pages sit beside their own archive column (desktop), flush against the site sidebar; phones
 * get the kind tabs and recent issues above the page instead. The paper is centred beside the archive,
 * on white in the light theme, up to 1160px.
 */
export function ReportLayout({ kind, index, current, today, children }: { kind: ReportKind; index: ReportNavigationEntry[]; current: string | null; today: string; children: ReactNode }) {
  const { reader, loading } = useReader();
  const [target, setTarget] = useState<string | null>(null);
  function intercept(event: MouseEvent<HTMLDivElement>) {
    const link = (event.target as Element).closest("a");
    if (!link || link.origin !== window.location.origin || !/^\/(weekly|monthly)(?:\/|$)/.test(link.pathname) || reader?.plan === "premium" || loading) return;
    event.preventDefault();
    setTarget(link.pathname);
  }
  return (
    <div onClickCapture={intercept} className="report-shell lg:-mx-7 lg:-mb-[72px] lg:-mt-6 lg:flex lg:min-h-dvh">
      <PremiumAccessDialog open={target !== null} onClose={() => setTarget(null)} title="周报与月报" description="高级会员可阅读周报和月报。" returnTo={target ?? "/weekly"} />
      <ReportArchive kind={kind} index={index} current={current} />
      <div className="min-w-0 flex-1 pb-6 lg:flex lg:flex-col lg:items-center lg:px-10 lg:pb-16 lg:pt-9">
        <ReportPhoneNav kind={kind} index={index} current={current} today={today} />
        <div className="w-full lg:max-w-[1160px]">{children}</div>
      </div>
    </div>
  );
}
