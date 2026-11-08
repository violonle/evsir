// Public read layer, item level. Every exit (site API, v1, RSS, MCP, sitemap) reads
// items through these functions; visibility, release gate and body licences are applied here.
import type { CategoryKey, ChannelKey } from "@evsir/contracts/taxonomy";
import type { FeedItemSummary, ItemSummary, MediaView, SourceKind, XPostView } from "@evsir/contracts/site";
import { sql, type Db } from "../db.ts";
import { proxiedImage, proxiedImageSet } from "../media/imgproxy.ts";
import { displayTags } from "./rules.ts";

export interface ItemRow {
  id: string;
  revision: number;
  title: string;
  original_title: string | null;
  summary: string | null;
  reason: string | null;
  why_it_matters: string[];
  category: string | null;
  tags: string[];
  score: number | null;
  selected: boolean;
  eligible: boolean;
  channel: "news" | "x";
  url: string;
  published_at: Date | null;
  discovered_at: Date;
  timeline_at: Date;
  /** Reading-group anchor for a selected item (timeline_at otherwise). */
  sort_at: Date;
  first_party: boolean;
  visibility: string;
  body_mode: "full" | "summary";
  syndicate: boolean;
  indexable: boolean;
  visible_after: Date | null;
  backfill: boolean;
  fact_id: number | null;
  story_id: number | null;
  source_id: string;
  source_name: string;
  source_kind: SourceKind;
  /** Participation mode of the source now (editorial, hot_signal, isolated). */
  source_mode: string;
  source_icon: string | null;
  source_profile_url: string | null;
  social_original_title?: string | null;
  xhs_display_id?: string | null;
  article_media: Array<Record<string, unknown>> | null;
  post_text: string | null;
  x_post: Record<string, any> | null;
  author: string | null;
  language: string | null;
  story_public_id: string | null;
  story_title: string | null;
  zh_text: string | null;
  /** Chinese translation of the post an X post quotes. */
  quoted_zh: string | null;
}

/** Columns every item listing selects. Internal judgement details never leave this layer. */
export const ITEM_COLUMNS = sql`
  p.article_id AS id, p.revision, p.title, p.original_title, p.summary, p.reason, p.why_it_matters, p.category, p.tags, p.score,
  p.selected, p.eligible, p.channel, p.url, p.published_at, p.discovered_at, p.timeline_at, p.sort_at, p.first_party, p.visibility,
  p.body_mode, p.syndicate, p.indexable, p.visible_after, p.backfill, p.fact_id, p.story_id,
  s.id AS source_id, s.name AS source_name, s.kind AS source_kind, s.participation_mode AS source_mode, s.icon_url AS source_icon, s.config->>'profileUrl' AS source_profile_url, s.config->>'xhsDisplayId' AS xhs_display_id,
  a.x_post, a.author, a.language, a.raw #>> '{social,originalTitle}' AS social_original_title,
  a.media AS article_media,
  CASE WHEN (s.id ~ '^(weibo|toutiao)-[0-9]+$' OR (s.id ~ '^xhs-stage-[a-f0-9]{24}$' AND p.body_mode = 'full')) AND a.body_status = 'ok' AND p.visibility = 'public' THEN a.body_text END AS post_text,
  st.public_id::text AS story_public_id, st.title AS story_title,
  CASE WHEN p.channel = 'x' THEN tr.body_text END AS zh_text, qt.text_zh AS quoted_zh`;

/** Public API listings never render article bodies, X media or story metadata. */
export type ApiItemRow = Pick<ItemRow, "id" | "title" | "original_title" | "summary" | "source_name" | "url" | "published_at" | "discovered_at" | "category" | "score" | "selected" | "reason">;
export const API_ITEM_COLUMNS = sql`
  p.article_id AS id, p.title, p.original_title, p.summary, s.name AS source_name, p.url,
  p.published_at, p.discovered_at, p.category, p.score, p.selected, p.reason`;
export const API_ITEM_FROM = sql`FROM publications p JOIN sources s ON s.id = p.source_id`;

/** A translation of an older revision is left out: the original changed after it (the worker translates it again). */
export const ITEM_FROM = sql`
  FROM publications p
  JOIN sources s ON s.id = p.source_id
  JOIN articles a ON a.id = p.article_id
  LEFT JOIN stories st ON st.id = p.story_id AND st.merged_into IS NULL
  LEFT JOIN translations tr ON tr.article_id = p.article_id AND tr.lang = 'zh' AND tr.revision >= a.revision
  LEFT JOIN quote_translations qt ON p.channel = 'x' AND qt.tweet_id = substring(a.x_post->'quoted'->>'url' from '/status/([0-9]+)')`;

/** Listed items: public, and a selected item only after its release gate. */
export function listedCondition(now: Date) {
  return sql`p.visibility = 'public' AND (NOT p.selected OR p.visible_after <= ${now})`;
}

/** Selected set as shown on the home timeline, v1 selected mode and RSS. */
export function selectedCondition(now: Date) {
  return sql`p.visibility = 'public' AND p.selected AND p.visible_after <= ${now}`;
}

export function channelCondition(channel: ChannelKey | null | undefined) {
  if (!channel || channel === "all") return sql``;
  if (channel === "firstParty") return sql`AND p.first_party`;
  if (channel === "social") return sql`AND (p.channel = 'x' OR EXISTS (SELECT 1 FROM sources social_source WHERE social_source.id = p.source_id AND social_source.tags @> ARRAY['社交媒体']::text[]))`;
  return sql`AND p.channel = ${channel}`;
}

export function categoryCondition(category: CategoryKey | null | undefined) {
  if (!category) return sql``;
  return sql`AND p.category = ${category}`;
}

export function tagCondition(tag: string | null | undefined) {
  if (!tag) return sql``;
  return sql`AND p.tags @> ${[tag]}::text[]`;
}

export function topicCondition(topicTags: string[] | null | undefined) {
  if (!topicTags || topicTags.length === 0) return sql``;
  return sql`AND p.tags && ${topicTags}::text[]`;
}

function mediaView(m: Record<string, any>, mode: "card" | "thumb" | "full" = "thumb", responsive = false): MediaView | null {
  const url = proxiedImage(m.url, mode);
  if (!url) return null;
  return {
    kind: m.kind === "video" ? "video" : "image",
    url,
    ...(responsive && proxiedImageSet(m.poster ?? m.url, mode === "full" ? "body" : "card") ? { srcSet: proxiedImageSet(m.poster ?? m.url, mode === "full" ? "body" : "card")! } : {}),
    width: typeof m.width === "number" ? m.width : null,
    height: typeof m.height === "number" ? m.height : null,
    alt: m.alt ?? null,
    poster: m.poster ? proxiedImage(m.poster, mode === "card" ? "card" : "thumb") : null,
  };
}

function articleMedia(row: Pick<ItemRow, "article_media" | "channel">, mode: "card" | "full", responsive: boolean, limit = 6): MediaView[] {
  if (row.channel !== "news" || !Array.isArray(row.article_media)) return [];
  return row.article_media
    .map((raw) => mediaView(typeof raw === "string" ? { kind: "image", url: raw } : raw, mode, responsive))
    .filter((media): media is MediaView => media !== null)
    .slice(0, limit);
}

export function xView(row: Pick<ItemRow, "x_post" | "zh_text"> & Partial<Pick<ItemRow, "quoted_zh">>, compact = false, responsive = compact): XPostView | null {
  const x = row.x_post;
  if (!x) return null;
  const quoted = x.quoted && typeof x.quoted === "object"
    ? {
      authorName: String(x.quoted.authorName ?? ""), handle: String(x.quoted.handle ?? ""), text: String(x.quoted.text ?? ""), url: String(x.quoted.url ?? ""),
      translation: row.quoted_zh && row.quoted_zh.trim() !== String(x.quoted.text ?? "").trim() ? row.quoted_zh : null,
    }
    : null;
  const media = ((x.media ?? []) as Array<Record<string, any>>)
    .map((raw) => ({ raw, view: mediaView(raw, compact || !responsive ? "thumb" : "full", responsive) }))
    .filter((entry): entry is { raw: Record<string, any>; view: MediaView } => entry.view !== null);
  return {
    authorName: String(x.authorName ?? x.handle ?? ""),
    handle: String(x.handle ?? ""),
    avatarUrl: proxiedImage(x.avatarUrl, "avatar"),
    ...(responsive && proxiedImageSet(x.avatarUrl, "avatar") ? { avatarSrcSet: proxiedImageSet(x.avatarUrl, "avatar")! } : {}),
    text: String(x.text ?? ""),
    translation: row.zh_text && row.zh_text.trim() !== String(x.text ?? "").trim() ? row.zh_text : null,
    quoted,
    // A multi-image list grid is 112 CSS px wide; one image can be 240 px. Keep 3x pixels for both.
    // Detail retains full media for the lightbox; srcSet bounds the displayed image.
    media: media.map(({ raw, view }) => compact && media.length > 1 ? mediaView(raw, "card", responsive)! : view),
  };
}

/** First image in a news article or X post, normalized with the list-card proxy sizes. */
export function reportThumbnail(row: ItemRow): MediaView | null {
  const media = row.channel === "x" ? xView(row, true)?.media ?? [] : articleMedia(row, "card", true);
  return media.find((item) => item.kind === "image") ?? null;
}

export function toItemSummary(row: ItemRow): ItemSummary {
  const x = row.channel === "x" ? xView(row, true) : null;
  const uid = /^weibo-(\d+)$/.exec(row.source_id)?.[1];
  const toutiaoUid = /^toutiao-(\d+)$/.exec(row.source_id)?.[1];
  const toutiaoUrl = row.source_profile_url && /^https:\/\/www\.toutiao\.com\/c\/user\/token\/[A-Za-z0-9_=-]+\/?$/.test(row.source_profile_url) ? row.source_profile_url : null;
  const xueqiuId = /^xueqiu-stage-(\d+)-(?:original|long)$/.exec(row.source_id)?.[1];
  const zhihuId = /^zhihu-stage-(.+)-(?:answers|posts)$/.exec(row.source_id)?.[1];
  const xhsId = /^xhs-stage-([a-f0-9]{24})$/.exec(row.source_id)?.[1];
  const socialId = xueqiuId ?? zhihuId ?? xhsId;
  const avatar = row.source_icon && !/favicon/i.test(row.source_icon) ? row.source_icon : null;
  return {
    id: row.id,
    revision: row.revision,
    title: row.title,
    originalTitle: uid && row.body_mode !== "full" ? null : row.original_title,
    socialTitle: row.social_original_title?.trim() || null,
    summary: row.summary,
    reason: row.selected ? row.reason : null,
    source: {
      id: row.source_id,
      name: row.source_name,
      kind: row.source_kind,
      firstParty: row.first_party,
      ...(uid ? { weibo: { uid, name: row.source_name.replace(/^微博\s*[·•]\s*/, ""), profileUrl: `https://weibo.com/u/${uid}`, avatarUrl: proxiedImage(avatar, "avatar"), ...(proxiedImageSet(avatar, "avatar") ? { avatarSrcSet: proxiedImageSet(avatar, "avatar")! } : {}) } } : {}),
      ...(toutiaoUid && toutiaoUrl ? { toutiao: { uid: toutiaoUid, name: row.source_name.replace(/^头条\s*[·•]\s*/, ""), profileUrl: toutiaoUrl, avatarUrl: proxiedImage(avatar, "avatar"), ...(proxiedImageSet(avatar, "avatar") ? { avatarSrcSet: proxiedImageSet(avatar, "avatar")! } : {}) } } : {}),
      ...(socialId ? { social: { uid: xhsId ? (row.xhs_display_id || xhsId) : socialId, name: row.source_name.replace(/^(?:雪球|知乎|小红书)\s*[·•]\s*/, "").replace(/\s*[·•]\s*(?:回答|文章)$/, ""), profileUrl: xueqiuId ? `https://xueqiu.com/u/${socialId}` : xhsId ? `https://www.xiaohongshu.com/user/profile/${xhsId}` : `https://www.zhihu.com/people/${socialId}`, avatarUrl: proxiedImage(avatar, "avatar"), ...(proxiedImageSet(avatar, "avatar") ? { avatarSrcSet: proxiedImageSet(avatar, "avatar")! } : {}) } } : {}),
      iconUrl: proxiedImage(row.source_icon, "avatar"),
      ...(proxiedImageSet(row.source_icon, "avatar") ? { iconSrcSet: proxiedImageSet(row.source_icon, "avatar")! } : {}),
    },
    links: { site: `/items/${row.id}`, original: row.url },
    publishedAt: row.published_at?.toISOString() ?? null,
    discoveredAt: row.discovered_at.toISOString(),
    timelineAt: row.timeline_at.toISOString(),
    category: (row.category as CategoryKey | null) ?? null,
    tags: displayTags(row.tags),
    score: row.score === null ? null : Math.round(Number(row.score)),
    selected: row.selected,
    channel: row.channel,
    media: articleMedia(row, "full", true, uid || toutiaoUid || xhsId ? 9 : 6),
    story: row.story_public_id ? { publicId: row.story_public_id, title: row.story_title ?? "" } : null,
    x,
  };
}

const xhsIdForFeed = (id: string) => /^xhs-stage-[a-f0-9]{24}$/.test(id);

/** Project the shared public article into the exact fields a site card renders. */
export function toFeedItemSummary(row: ItemRow): FeedItemSummary {
  const item = toItemSummary(row);
  return {
    id: item.id, title: item.title, summary: item.summary, reason: item.reason,
    source: { name: item.source.name, ...(item.source.weibo ? { weibo: item.source.weibo } : {}), ...(item.source.toutiao ? { toutiao: item.source.toutiao } : {}), ...(item.source.social ? { social: item.source.social } : {}) }, socialTitle: item.socialTitle, publishedAt: item.publishedAt, timelineAt: item.timelineAt,
    category: item.category, tags: item.tags, score: item.score, selected: item.selected, channel: item.channel,
    media: articleMedia(row, "card", true, item.source.weibo || item.source.toutiao || xhsIdForFeed(row.source_id) ? 9 : 1),
    ...((item.source.weibo || item.source.toutiao || xhsIdForFeed(row.source_id) || item.channel === "x") ? { postText: (item.source.weibo || item.source.toutiao || xhsIdForFeed(row.source_id)) ? row.post_text : (typeof row.x_post?.text === "string" ? row.x_post.text : null) } : {}),
    x: item.x ? {
      authorName: item.x.authorName, handle: item.x.handle, avatarUrl: item.x.avatarUrl,
      ...(item.x.avatarSrcSet ? { avatarSrcSet: item.x.avatarSrcSet } : {}), media: item.x.media,
      quoted: item.x.quoted ? { authorName: item.x.quoted.authorName, handle: item.x.quoted.handle, text: item.x.quoted.text, translation: item.x.quoted.translation } : null,
    } : null,
  };
}

export async function fetchItemsByIds(ids: string[], db: Db = sql): Promise<Map<string, ItemRow>> {
  if (ids.length === 0) return new Map();
  const rows = await db<ItemRow[]>`SELECT ${ITEM_COLUMNS} ${ITEM_FROM} WHERE p.article_id IN ${db(ids)}`;
  return new Map(rows.map((r) => [r.id, r]));
}
