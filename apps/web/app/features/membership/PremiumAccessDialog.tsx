import { useEffect, useRef } from "react";
import { PremiumAccessWall } from "./PremiumAccessWall";
import type { PremiumAccess } from "../../lib/membership.server";

export function PremiumAccessDialog({ open, onClose, title, description, returnTo, access }: {
  open: boolean; onClose: () => void; title: string; description: string; returnTo: string; access?: PremiumAccess;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  return <dialog ref={dialog} onClose={onClose} className="m-auto max-h-[90vh] w-[min(96vw,900px)] overflow-y-auto border border-line bg-surface p-4 text-ink backdrop:bg-black/50 sm:p-6">
    <div className="flex justify-end"><button type="button" onClick={onClose} aria-label="关闭" className="px-2 py-1 text-xl text-ink-3">×</button></div>
    {open && <PremiumAccessWall title={title} description={description} returnTo={returnTo} access={access} />}
  </dialog>;
}
