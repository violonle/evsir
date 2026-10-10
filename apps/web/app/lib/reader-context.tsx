import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export interface Reader {
  id: number;
  email: string;
  displayName: string | null;
  plan: "free" | "premium";
  capabilities: { analystEnabled: boolean; watchlistLimit: number | null };
}

interface ReaderState {
  reader: Reader | null;
  csrf: string | null;
  bookmarkIds: ReadonlySet<string>;
  loading: boolean;
  refresh: () => Promise<void>;
  setBookmarked: (id: string, saved: boolean) => void;
}

const ReaderContext = createContext<ReaderState | null>(null);

export function ReaderProvider({ children }: { children: ReactNode }) {
  const [reader, setReader] = useState<Reader | null>(null);
  const [csrf, setCsrf] = useState<string | null>(null);
  const [bookmarkIds, setBookmarkIds] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      if (!response.ok) throw new Error("reader lookup failed");
      const data = await response.json() as { user: { id: string | number; email: string; name?: string | null; plan: "free" | "premium"; capabilities: Reader["capabilities"] } | null; csrf?: string };
      const current = data.user ? { id: Number(data.user.id), email: data.user.email, displayName: data.user.name || null, plan: data.user.plan, capabilities: data.user.capabilities } : null;
      setReader(current);
      setCsrf(data.csrf ?? null);
      if (!current) {
        setBookmarkIds(new Set());
      } else {
        const bookmarksResponse = await fetch("/api/member/bookmark-ids", { cache: "no-store" });
        const bookmarks = bookmarksResponse.ok ? await bookmarksResponse.json() as { ids?: string[] } : { ids: [] };
        setBookmarkIds(new Set(bookmarks.ids ?? []));
      }
    } catch {
      setReader(null);
      setCsrf(null);
      setBookmarkIds(new Set());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const setBookmarked = useCallback((id: string, saved: boolean) => {
    setBookmarkIds((current) => {
      const next = new Set(current);
      if (saved) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  return <ReaderContext.Provider value={{ reader, csrf, bookmarkIds, loading, refresh, setBookmarked }}>{children}</ReaderContext.Provider>;
}

export function useReader(): ReaderState {
  const value = useContext(ReaderContext);
  if (!value) throw new Error("useReader must be used inside ReaderProvider");
  return value;
}
