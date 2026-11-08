// Share poster preview: the server-rendered poster includes a QR code to the public article.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Presence } from "../../components/ui/Presence";
import { IconClose, IconDownload, IconImage, IconShare } from "../../components/icons";

export default function PosterSheet({ id, title, open, onClose, src: posterSrc, downloadName, aspect = "3/4" }: { id: string; title: string; open: boolean; onClose: () => void; src?: string; downloadName?: string; aspect?: "3/4" | "9/14" }) {
  const src = posterSrc ?? `/og/posters/${id}.png?v=poster-2026-10-03.4`;
  const fileName = downloadName ?? `evsir2-${id}.png`;
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [canShareFile, setCanShareFile] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoaded(false);
    setFailed(false);
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    try {
      setCanShareFile(!!navigator.canShare?.({ files: [new File([], "poster.png", { type: "image/png" })] }));
    } catch {
      setCanShareFile(false);
    }
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose, id]);

  async function share() {
    try {
      const blob = await (await fetch(src)).blob();
      await navigator.share({ files: [new File([blob], `evsir2-${id}.png`, { type: "image/png" })], title });
    } catch {
      // A cancelled or unsupported share leaves the save action available.
    }
  }

  if (typeof document === "undefined") return null;

  // The sheet is launched from story/feed cards that animate with transforms on hover. A fixed
  // descendant of those cards becomes fixed to the card instead of the viewport, so render overlays
  // at the document root.
  return createPortal(
    <Presence show={open} enter="anim-fade-in" exit="anim-fade-out" duration={220}>
      <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
        <button type="button" aria-label="关闭海报预览" className="absolute inset-0 bg-[rgba(8,14,15,0.58)] backdrop-blur-[3px]" onClick={onClose} />
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="poster-sheet-title"
          className="poster-sheet anim-sheet-in relative z-10 flex max-h-[92dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-control border border-line bg-surface shadow-[var(--shadow-pop)]"
        >
          <span className="mx-auto mt-3 h-1 w-10 shrink-0 rounded-full bg-line-strong sm:hidden" aria-hidden="true" />

          <header className="flex shrink-0 items-start justify-between gap-4 px-5 pb-3 pt-4 sm:px-6 sm:pb-4 sm:pt-5">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold tracking-[0.16em] text-accent">EVSIR · 分享海报</p>
              <h2 id="poster-sheet-title" className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-ink">海报预览</h2>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-3">保存图片，或分享给朋友与朋友圈</p>
            </div>
            <button type="button" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink-3 transition-colors hover:border-line-strong hover:bg-bg-sunk hover:text-ink" aria-label="关闭">
              <IconClose size={16} />
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3 sm:px-6">
            <div className={`relative mx-auto ${aspect === "9/14" ? "aspect-[9/14]" : "aspect-[3/4]"} w-full max-w-[320px] overflow-hidden rounded-control border border-line bg-bg-sunk`}>
              {!loaded && !failed && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-surface-2 text-ink-3">
                  <span className="grid size-10 place-items-center rounded-full bg-accent-soft text-accent"><IconImage size={20} /></span>
                  <span className="text-[12px] font-medium">正在准备海报预览</span>
                  <span className="text-[11px] text-ink-4">包含二维码，可扫码查看详情</span>
                </div>
              )}
              {failed ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-2 px-5 text-center">
                  <IconImage size={25} className="text-ink-4" />
                  <p className="text-[13px] font-medium text-ink-2">海报暂时无法加载</p>
                  <p className="text-[11px] leading-relaxed text-ink-4">请关闭后重新打开海报预览。</p>
                </div>
              ) : (
                <img
                  src={src}
                  alt={`${title} · 分享海报`}
                  className={`size-full bg-surface object-cover transition-[opacity,transform] duration-[250ms] ${loaded ? "scale-100 opacity-100" : "scale-[0.985] opacity-0"}`}
                  onLoad={() => setLoaded(true)}
                  onError={() => setFailed(true)}
                />
              )}
            </div>
          </div>

          <footer style={{ paddingBottom: "max(20px, env(safe-area-inset-bottom))" }} className="shrink-0 border-t border-line-soft bg-surface px-5 pt-3.5 sm:px-6 sm:pt-4">
            <p className="mb-3 text-center text-[11.5px] text-ink-3">海报已包含二维码，长按可保存或转发</p>
            <div className="mx-auto flex w-full max-w-[340px] gap-2.5">
              <a
                href={src}
                download={fileName}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-control bg-accent px-4 text-[13px] font-semibold text-accent-contrast transition-colors hover:bg-accent-ink"
              >
                <IconDownload size={16} /> 保存图片
              </a>
              {canShareFile && (
                <button type="button" onClick={share} disabled={!loaded || failed} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-[13px] font-semibold text-ink transition-colors hover:border-ink-4 disabled:cursor-not-allowed disabled:opacity-45">
                  <IconShare size={16} /> 分享
                </button>
              )}
            </div>
          </footer>
        </section>
      </div>
    </Presence>,
    document.body,
  );
}
