// Read-only adapter for a locally operated Xiaohongshu MCP sidecar.
import { credential } from '../config.ts';
import { textToHtml } from '../content/sanitize.ts';
import { FetchError, type Candidate, type SourceRow } from './types.ts';

export class XhsCollectorBusy extends FetchError {}

const validId = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{24}$/.test(s);
const validToken = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_=-]{10,512}$/.test(s);
const imageUrl = (s: unknown): string | null => {
  if (typeof s !== 'string') return null;
  try { const u = new URL(s); if (!['http:', 'https:'].includes(u.protocol) || !/(?:^|\.)xhscdn\.com$/.test(u.hostname)) return null; u.protocol = 'https:'; return u.toString(); } catch { return null; }
};

async function call(path: '/api/v1/user/profile' | '/api/v1/feeds/detail', body: object): Promise<any> {
  const base = new URL(process.env.XHS_MCP_URL || 'http://127.0.0.1:18061');
  if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]', 'xhs-readonly'].includes(base.hostname) || (base.hostname === 'xhs-readonly' && base.port !== '18062') || base.username || base.password || base.pathname !== '/' || base.search || base.hash) throw new FetchError('XHS MCP must use a local loopback origin');
  const token = credential('collectors', 'XHS_MCP_AUTH_TOKEN');
  if (!token) throw new FetchError('XHS MCP authentication is not configured');
  const response = await fetch(new URL(path, base), { method: 'POST', headers: { 'authorization': `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(45_000) });
  if (response.status === 503 && response.headers.get('x-xhs-gateway-busy') === '1') throw new XhsCollectorBusy('XHS collector busy', 503);
  if (!response.ok) throw new FetchError(`XHS MCP HTTP ${response.status}`, response.status);
  const data = await response.json() as any;
  if (!data?.success || !data?.data?.data) throw new FetchError('XHS MCP returned an invalid response');
  return data.data.data;
}

export async function fetchXhsProfile(source: SourceRow): Promise<{candidates: Candidate[]; avatar: string | null}> {
  const id = source.config.xhsUserId;
  if (!validId(id)) throw new FetchError('invalid XHS user ID');
  const tokensRaw = credential('collectors', 'XHS_MCP_PROFILE_TOKENS');
  let token: unknown;
  try { token = tokensRaw ? JSON.parse(tokensRaw)[id] : null; } catch { throw new FetchError('invalid XHS profile token configuration'); }
  if (!validToken(token)) throw new FetchError('XHS profile token unavailable');
  const profile = await call('/api/v1/user/profile', { user_id: id, xsec_token: token });
  if (!Array.isArray(profile.feeds) || !profile.feeds.length) throw new FetchError('XHS profile has no notes; refusing to reset baseline');
  const candidates: Candidate[] = [];
  for (const feed of profile.feeds) {
    const card = feed?.noteCard; const noteId = feed?.id; const noteToken = feed?.xsecToken;
    if (!validId(noteId) || !validToken(noteToken) || card?.user?.userId !== id) continue;
    const url = new URL(`https://www.xiaohongshu.com/explore/${noteId}`);
    url.searchParams.set('xsec_token', noteToken); url.searchParams.set('xsec_source', 'pc_user');
    candidates.push({ url: url.toString(), identityKey: `xhs:${noteId}`, title: String(card.displayTitle || '小红书笔记'), author: String(card.user.nickname || source.name), bodyStatus: 'pending' });
  }
  if (!candidates.length) throw new FetchError('XHS profile returned no valid author notes');
  return { candidates, avatar: imageUrl(profile.userBasicInfo?.imageb || profile.userBasicInfo?.images) };
}

export async function fetchXhsDetail(candidate: Candidate, source: SourceRow): Promise<Candidate> {
  const url = new URL(candidate.url); const id = url.pathname.split('/').pop(); const token = url.searchParams.get('xsec_token');
  if (!validId(id) || !validToken(token)) throw new FetchError('invalid XHS note reference');
  const result = await call('/api/v1/feeds/detail', { feed_id: id, xsec_token: token, load_all_comments: false });
  const note = result.note;
  if (note?.noteId !== id || note?.user?.userId !== source.config.xhsUserId) throw new FetchError('XHS note identity mismatch');
  const title = typeof note.title === 'string' ? note.title.trim() : '';
  const content = typeof note.desc === 'string' ? note.desc.trim() : '';
  const timestamp = Number(note.time); const date = Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp) : null;
  const images = (Array.isArray(note.imageList) ? note.imageList : []).slice(0, 9).map((image: any) => imageUrl(image.urlDefault || image.urlPre)).filter((u: string | null): u is string => !!u).map((url: string) => ({ kind: 'image' as const, url }));
  return { ...candidate, title: title || content.slice(0, 80) || '小红书笔记', publishedAt: date && Number.isFinite(date.getTime()) ? date : null, excerpt: content.slice(0, 300) || null, bodyText: content || null, bodyHtml: content ? textToHtml(content) : null, bodyStatus: content ? 'ok' : 'none', media: images, raw: { social: { originalTitle: title || null } } };
}
