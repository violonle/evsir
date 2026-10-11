/* B端 API client：/api/b2b/*（vite 代理到本地 API :3001）
   失败时返回 null，页面降级使用 mock 数据 */

async function get<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(path, { credentials: "include" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function post<T>(path: string, body: unknown): Promise<T | null> {
  try {
    const res = await fetch(path, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function put<T>(path: string, body: unknown): Promise<T | null> {
  try {
    const res = await fetch(path, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export interface ApiFeedItem {
  id: string;
  title: string;
  summary: string | null;
  source: { name: string };
  channel: "news" | "x" | "firstParty";
  score: number;
  reason: string | null;
  timelineAt: string;
  selected?: boolean;
}

export interface ApiTimeline {
  cards: { item: ApiFeedItem }[];
  nextCursor: string | null;
}

export interface ApiHotEntry {
  rank: number;
  title: string;
  heat: number;
  trend: "up" | "down" | "new" | "flat" | "unknown";
}

export interface ApiTrend {
  slug: string;
  name: string;
  direction: "up" | "down" | "flat" | "new";
  recentCount: number;
  dailyCounts: { day: string; count: number }[];
}

export interface ApiGraph {
  entities: { id: string; name: string; type: string }[];
  relations: { source: string; target: string; confidence: number }[];
}

export interface ApiThread {
  slug: string;
  name: string;
  group: "company" | "field" | "genre";
  description: string | null;
  itemCount: number;
}

export interface ApiExpert {
  id: number;
  name: string;
  title: string | null;
  affiliation: string | null;
  expertiseTags: string[];
}

export interface ApiExpertArticle {
  id: number;
  expertId: number;
  expertName: string;
  title: string;
  summary: string | null;
  entityIds: string[];
  publishedAt: string | null;
  tierRequired: string;
}

export interface ApiWeekly {
  id: number;
  title: string;
  summary: string | null;
  entityIds: string[];
  source: "manual" | "auto";
  periodLabel: string | null;
  publishedAt: string | null;
}

export interface ApiFinancials {
  entityId: string;
  report: {
    report: { period: string; summary: string | null };
    metrics: { metricKey: string; metricValue: number | null; unit: string | null }[];
  } | null;
  brandWeekly: { title: string; sourceName: string | null; summary: string | null }[];
  institutions: { title: string; sourceName: string | null }[];
  analysis: { title: string; body: string | null } | null;
}

export interface ApiThreadSignal {
  id: string;
  title: string;
  summary: string | null;
  source: { name: string };
  timelineAt: string;
  url?: string | null;
}

export interface ApiThreadSignal {
  id: string;
  title: string;
  summary: string | null;
  source: { name: string };
  timelineAt: string;
  url?: string | null;
}

export interface ApiThreadDetail {
  thread: ApiThread;
  signals: ApiThreadSignal[];
}

export interface ApiGraphEntity {
  id: string;
  name: string;
  type: string;
  description: string | null;
  aliases: string[];
  mentionCount: number;
  latestAt: string | null;
}

export interface ApiGraphRelation {
  entity: { id: string; name: string; type: string };
  sourceArticle: { id: string; title: string } | null;
  evidenceCount: number;
  latestAt: string;
}

export interface ApiGraphEvidence {
  articleId: string;
  title: string;
  summary: string | null;
  sourceName: string;
  timelineAt: string;
}

export interface ApiEntityDetail {
  entity: ApiGraphEntity;
  relations: ApiGraphRelation[];
  evidence: ApiGraphEvidence[];
}

export interface ApiCustomPlan {
  id: number;
  title: string;
  keywords: string[];
  sources: string[];
  updateCycle: "realtime" | "daily" | "weekly";
  wishlist: string | null;
}

export interface ApiPlanDashboard {
  plan: ApiCustomPlan;
  feed: { id: string; title: string; summary: string | null }[];
  trends: ApiTrend[];
  signals: ApiTrend[];
  threads: ApiThread[];
}

export interface ApiMeUser {
  id: string;
  email: string;
  displayName: string | null;
  plan?: string;
  org: { id: number; name: string; role: string } | null;
}

export const api = {
  intel: (category: string | null, channel = "all") =>
    get<ApiTimeline>(`/api/b2b/intel?${new URLSearchParams({ ...(category ? { category } : {}), channel })}`),
  hot: () => get<ApiHotEntry[]>("/api/b2b/hot"),
  trends: () => get<ApiTrend[]>("/api/b2b/trends"),
  graph: () => get<ApiGraph>("/api/b2b/graph/network"),
  entityDetail: (id: string) => get<ApiEntityDetail>(`/api/b2b/graph/entities/${id}`),
  threads: () => get<{ threads: ApiThread[] }>("/api/b2b/threads"),
  threadDetail: (slug: string) => get<ApiThreadDetail>(`/api/b2b/threads/${slug}`),
  experts: () => get<ApiExpert[]>("/api/b2b/experts"),
  expertArticles: () => get<ApiExpertArticle[]>("/api/b2b/expert-articles"),
  weekly: () => get<ApiWeekly[]>("/api/b2b/weekly"),
  financials: (entityId: string, period?: string) =>
    get<ApiFinancials>(`/api/b2b/financials/${entityId}${period ? `?period=${period}` : ""}`),
  customPlans: () => get<ApiCustomPlan[]>("/api/b2b/custom-plans"),
  createCustomPlan: (input: { title: string; keywords: string[]; sources?: string[]; updateCycle?: string; wishlist?: string | null }) =>
    post<ApiCustomPlan>("/api/b2b/custom-plans", input),
  planDashboard: (id: number) => get<ApiPlanDashboard>(`/api/b2b/custom-plans/${id}/dashboard`),
  login: (email: string, password: string) =>
    post<{ user: { id: string; email: string } }>("/api/b2b/auth/login", { email, password }),
  register: (email: string, password: string, displayName?: string) =>
    post<{ user: { id: string; email: string } }>("/api/b2b/auth/register", { email, password, displayName }),
  logout: () => post<{ success: boolean }>("/api/b2b/auth/logout", {}),
  me: () => get<{ user: ApiMeUser | null }>("/api/b2b/auth/me"),
  updateProfile: (input: { displayName?: string; currentPassword?: string; newPassword?: string }) =>
    put<{ success: boolean }>("/api/b2b/auth/profile", input),
};
