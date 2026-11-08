import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Presence } from "../../components/ui/Presence";
import { IconArrowUpRight, IconClose } from "../../components/icons";
import { CopyLinkIcon, MomentsIcon, PosterLinkIcon, WechatIcon } from "./ShareBrandIcons";

interface SharePanelProps {
  open: boolean;
  title: string;
  summary: string;
  url: string;
  onClose: () => void;
  onPoster: () => void;
}

export function SharePanel({ open, title, summary, url, onClose, onPoster }: SharePanelProps) {
  const [wechatGuideOpen, setWechatGuideOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open) {
      setWechatGuideOpen(false);
      setCopied(false);
      setCopyFailed(false);
      if (closeTimer.current) clearTimeout(closeTimer.current);
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (wechatGuideOpen) setWechatGuideOpen(false);
        else onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, wechatGuideOpen]);

  async function copyShareText() {
    const fullUrl = /^https?:\/\//i.test(url) ? url : new URL(url, window.location.origin).toString();
    const text = `【EVSir 情报】${title}\n${fullUrl}`;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(text);
    } catch {
      try {
        const input = document.createElement("textarea");
        input.value = text;
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        let success = false;
        try {
          input.select();
          success = document.execCommand("copy");
        } finally {
          document.body.removeChild(input);
        }
        if (!success) throw new Error("copy failed");
      } catch {
        setCopyFailed(true);
        return;
      }
    }

    setCopyFailed(false);
    setCopied(true);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(onClose, 1200);
  }

  async function shareWithFriend() {
    if (/MicroMessenger/i.test(navigator.userAgent)) {
      setWechatGuideOpen(true);
      return;
    }

    if (navigator.share) {
      try {
        const fullUrl = /^https?:\/\//i.test(url) ? url : new URL(url, window.location.origin).toString();
        await navigator.share({ title: `EVSir | ${title}`, text: summary || undefined, url: fullUrl });
        onClose();
        return;
      } catch {
        // Match the original EVSir behavior: unsupported or cancelled native share falls back to copy.
      }
    }
    await copyShareText();
  }

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <>
      <Presence show={open} enter="anim-fade-in" exit="anim-fade-out" duration={180}>
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <button type="button" aria-label="关闭分享面板" className="absolute inset-0 bg-[rgba(8,14,15,0.55)] backdrop-blur-[3px]" onClick={onClose} />
          <section role="dialog" aria-modal="true" aria-labelledby="share-panel-title" className="relative z-10 max-h-[90dvh] w-full max-w-[480px] overflow-y-auto rounded-control border border-line bg-surface px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 shadow-[var(--shadow-pop)] sm:px-6 sm:pb-6 sm:pt-5">
            <span className="mx-auto mb-4 block h-1 w-10 rounded-full bg-line-strong sm:hidden" aria-hidden="true" />
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold tracking-[0.16em] text-accent">EVSIR · 情报分享</p>
                <h2 id="share-panel-title" className="mt-1 text-[18px] font-semibold tracking-[-0.02em] text-ink">分享这条情报</h2>
                <p className="mt-1 text-[12px] text-ink-3">选择发送方式，或保存海报分享给朋友</p>
              </div>
              <button type="button" onClick={onClose} aria-label="关闭" className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink-3 transition-colors hover:border-line-strong hover:bg-bg-sunk hover:text-ink">
                <IconClose size={16} />
              </button>
            </div>

            <div className="mt-5 rounded-control border border-line bg-bg-sunk/70 px-4 py-3.5">
              <p className="line-clamp-2 text-[13px] font-semibold leading-[1.55] text-ink">{title}</p>
              {summary && <p className="mt-1.5 line-clamp-2 text-[12px] leading-relaxed text-ink-3">{summary}</p>}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3">
              <button type="button" onClick={() => void shareWithFriend()} className="group flex min-h-[76px] min-w-0 items-center gap-3 rounded-control border border-line bg-surface p-3 text-left transition-all hover:border-[#28c445]/50 hover:bg-[#28c445]/[0.035] active:scale-[0.99]">
                <span className="grid size-12 shrink-0 place-items-center transition-transform group-hover:scale-[1.03]">
                  <WechatIcon className="size-11" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-ink">微信好友</span>
                  <span className="mt-1 block text-[11px] leading-[1.4] text-ink-3">通过微信或系统分享发送</span>
                </span>
              </button>

              <button type="button" onClick={() => { onClose(); onPoster(); }} className="group flex min-h-[76px] min-w-0 items-center gap-3 rounded-control border border-line bg-surface p-3 text-left transition-all hover:border-[#f57659]/50 hover:bg-[#f57659]/[0.035] active:scale-[0.99]">
                <span className="grid size-12 shrink-0 place-items-center transition-transform group-hover:scale-[1.03]">
                  <MomentsIcon className="size-11" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-ink">朋友圈</span>
                  <span className="mt-1 block text-[11px] leading-[1.4] text-ink-3">生成带二维码的分享海报</span>
                </span>
              </button>

              <button type="button" onClick={() => { onClose(); onPoster(); }} className="group flex min-h-[76px] min-w-0 items-center gap-3 rounded-control border border-line bg-surface p-3 text-left transition-all hover:border-accent/40 hover:bg-accent-softer active:scale-[0.99]">
                <span className="grid size-12 shrink-0 place-items-center transition-transform group-hover:scale-[1.03]">
                  <PosterLinkIcon className="size-11" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-ink">生成海报</span>
                  <span className="mt-1 block text-[11px] leading-[1.4] text-ink-3">预览并保存高清图片</span>
                </span>
              </button>

              <button type="button" onClick={() => void copyShareText()} className="group flex min-h-[76px] min-w-0 items-center gap-3 rounded-control border border-line bg-surface p-3 text-left transition-all hover:border-accent/40 hover:bg-accent-softer active:scale-[0.99]">
                <span className="grid size-12 shrink-0 place-items-center transition-transform group-hover:scale-[1.03]">
                  <CopyLinkIcon className="size-11" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-ink">{copied ? "已复制" : "复制链接"}</span>
                  <span className="mt-1 block text-[11px] leading-[1.4] text-ink-3">复制标题与阅读链接</span>
                </span>
              </button>
            </div>

            {copied && <p role="status" className="mt-3 rounded-control bg-accent-soft px-3 py-2.5 text-center text-[12px] font-medium text-accent">链接与分享摘要已复制到剪贴板</p>}
            {copyFailed && <p role="status" className="mt-3 rounded-control bg-bg-sunk px-3 py-2.5 text-center text-[12px] text-ink-3">复制失败，请检查浏览器权限后重试</p>}
            <button type="button" onClick={onClose} className="mt-3 h-10 w-full rounded-control text-[12px] font-medium text-ink-3 transition-colors hover:bg-bg-sunk hover:text-ink">取消</button>
          </section>
        </div>
      </Presence>

      <Presence show={wechatGuideOpen} enter="anim-fade-in" exit="anim-fade-out" duration={150}>
        <div role="dialog" aria-modal="true" aria-label="微信分享引导" className="fixed inset-0 z-[60] flex flex-col items-end justify-start bg-black/80 px-6 pt-6 text-white backdrop-blur-sm">
          <button type="button" aria-label="关闭微信分享提示" className="absolute inset-0" onClick={() => setWechatGuideOpen(false)} />
          <div className="relative z-10 flex flex-col items-end">
            <div className="flex animate-bounce items-center gap-2 text-amber-300">
              <span className="text-[14px] font-semibold">点击右上角菜单</span>
              <IconArrowUpRight size={30} />
            </div>
            <div className="mt-3 max-w-xs rounded-card border border-white/20 bg-white/10 p-4 text-right backdrop-blur-md">
              <p className="text-[15px] font-medium leading-relaxed">点击微信右上角 <span className="rounded bg-white/20 px-1.5 py-0.5 font-bold">···</span></p>
              <p className="mt-2 text-[12px] leading-5 text-white/70">选择「发送给朋友」或「分享到朋友圈」即可完成转发</p>
            </div>
          </div>
          <div className="relative z-10 mt-auto flex w-full justify-center pb-12">
            <button type="button" onClick={() => setWechatGuideOpen(false)} className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-5 py-2 text-[12px] font-medium text-white transition hover:bg-white/20">
              <IconClose size={15} /> 我知道了
            </button>
          </div>
        </div>
      </Presence>
    </>,
    document.body,
  );
}
