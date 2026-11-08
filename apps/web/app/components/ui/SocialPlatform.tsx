import type { FeedItemSummary } from "@evsir/contracts/site";
import { SourceAvatar } from "./SourceAvatar";

type SocialSource = FeedItemSummary["source"];
const platforms = {
  xiaohongshu: { label: "小红书", icon: "/platforms/xiaohongshu.svg" },
  weibo: { label: "微博", icon: "/platforms/weibo.svg" },
  zhihu: { label: "知乎", icon: "/platforms/zhihu.svg" },
  xueqiu: { label: "雪球", icon: "/platforms/xueqiu.png" },
  toutiao: { label: "今日头条", icon: "/platforms/toutiao.ico" },
} as const;

type Platform = keyof typeof platforms;
export function socialPlatform(source: SocialSource): Platform | null {
  if (source.weibo) return "weibo";
  if (source.toutiao) return "toutiao";
  if (/^小红书\s*[·•]/.test(source.name)) return "xiaohongshu";
  if (/^微博\s*[·•]/.test(source.name)) return "weibo";
  if (/^(?:今日头条|头条)\s*[·•]/.test(source.name)) return "toutiao";
  if (/^知乎\s*[·•]/.test(source.name)) return "zhihu";
  if (/^雪球\s*[·•]/.test(source.name)) return "xueqiu";
  return null;
}

export function SocialPlatform({ platform }: { platform: Platform }) {
  const { label, icon } = platforms[platform];
  return <span className="inline-flex shrink-0 items-center gap-1 text-ink-3"><img src={icon} alt="" width={16} height={16} className="size-4 object-contain" /><span>{label}</span></span>;
}

export function socialSourceName(name: string) {
  return name.replace(/^(?:微博|今日头条|头条|知乎|雪球|小红书)\s*[·•]\s*/, "").replace(/\s*[·•]\s*(?:回答|文章)$/, "");
}

/** Shared author identity for social posts, with enough room for the platform and ID. */
export function SocialIdentity({ source, detail = false }: { source: SocialSource; detail?: boolean }) {
  const platform = socialPlatform(source);
  if (!platform) return null;
  const profile = source.weibo ?? source.toutiao ?? source.social;
  const name = profile?.name ?? socialSourceName(source.name);
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="source-avatar-frame shrink-0 ring-1 ring-line-soft ring-offset-2 ring-offset-bg">
        <SourceAvatar name={name} avatarUrl={profile?.avatarUrl} avatarSrcSet={profile?.avatarSrcSet} size={detail ? 52 : 40} />
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        {detail && profile?.profileUrl ? (
          <a href={profile.profileUrl} target="_blank" rel="noopener noreferrer" className="relative z-10 truncate text-[17px] font-semibold leading-tight text-ink hover:text-accent">{name}</a>
        ) : <span className="truncate text-[15px] font-semibold leading-tight text-ink">{name}</span>}
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] leading-[18px] text-ink-4">
          <SocialPlatform platform={platform} />
          {profile?.uid && <span className="min-w-0 break-all">ID {profile.uid}</span>}
        </span>
      </span>
    </span>
  );
}
