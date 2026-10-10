import { titled } from "./lib/seo";
import { SITE } from "@evsir/industry/site";
import {
  isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData, useLocation, useNavigation, useRouteError, useRouteLoaderData,
  type ShouldRevalidateFunction,
} from "react-router";
import type { ReactNode } from "react";
import type { Route } from "./+types/root";
import "./app.css";
import { Sidebar } from "./components/shell/Sidebar";
import { MobileTabBar } from "./components/shell/MobileTabBar";
import { BackToTop, NavigationProgress } from "./components/shell/Chrome";
import { RingMark, Wordmark } from "./components/Logo";
import { ThemeSwitch } from "./components/shell/ThemeSwitch";
import { SearchField, SearchIconLink } from "./features/feed/Filters";
import { buttonClass } from "./components/ui/Controls";
import { THEME_BOOT_SCRIPT } from "./lib/local-state";
import { apiGet } from "./lib/api.server";
import { useHydratedFlag } from "./lib/hydration";
import { beijingDate, beijingWeekday } from "./lib/format";
import { IconBookmark, IconHeart, IconHistory, IconInfo, IconMessage, IconPlug } from "./components/icons";
import { ReaderProvider } from "./lib/reader-context";
import { ReaderMenu } from "./components/shell/ReaderMenu";

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.ico", sizes: "any" },
  { rel: "icon", type: "image/png", href: "/icon.png" },
  { rel: "apple-touch-icon", href: "/apple-icon.png" },
  { rel: "manifest", href: "/manifest.webmanifest" },
  { rel: "alternate", type: "application/rss+xml", title: `${SITE.name} — 精选`, href: "/feed.xml" },
];

interface SiteMeta {
  changelogVersion: string | null;
}

export async function loader({ request }: Route.LoaderArgs) {
  try {
    return await apiGet<SiteMeta>("/api/site/meta", { signal: request.signal });
  } catch {
    return { changelogVersion: null } satisfies SiteMeta;
  }
}

export const shouldRevalidate: ShouldRevalidateFunction = () => false;

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={SITE.locale} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#10120f" />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration getKey={(location) => location.key} />
        <Scripts />
      </body>
    </html>
  );
}

/** Only a page nobody matched falls back to this; every page names itself. */
export function meta({ error }: Route.MetaArgs) {
  if (!error) return [];
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return [{ title: titled(notFound ? "页面不存在" : "暂时无法加载") }, { name: "robots", content: "noindex" }];
}

function SiteHeader() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const [, month, day] = beijingDate(Date.now()).split("-").map(Number) as [number, number, number];
  const weekday = beijingWeekday(beijingDate(Date.now())).replace("星期", "周");
  const keep = {
    category: params.get("category"),
    channel: params.get("channel"),
    tag: params.get("tag"),
  };

  return (
    <header className="mb-5 flex flex-col gap-3 border-b border-line pb-4 sm:mb-7 sm:pb-6 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center justify-between lg:hidden">
        <Wordmark size={26} className="text-ink" />
        <div className="flex items-center gap-1">
          <SearchIconLink />
          <ReaderMenu />
          <ThemeSwitch />
        </div>
      </div>
      <div className="hidden lg:block">
        <div className="text-sm text-ink-3">{month}月{day}日 · {weekday}</div>
        <div className="mt-1 text-[12px] text-ink-4">汽车与科技情报版</div>
      </div>
      <div className="hidden items-center gap-3 lg:flex">
        <SearchField variant="track" defaultValue={params.get("q") ?? ""} keep={keep} />
        <ReaderMenu />
        <ThemeSwitch />
      </div>
    </header>
  );
}

function SiteFooter() {
  const evsirLinks = [
    { to: "https://cloujade.com", label: "关于我们", icon: IconInfo, external: true },
    { to: "/feedback?kind=contact", label: "联系我们", icon: IconMessage },
    { to: "/feedback?kind=source", label: "信源提报", icon: IconPlug },
    { to: "/watchlists", label: "观察清单", icon: IconBookmark },
  ];
  const moreLinks = [
    { to: "/agent", label: "Agent 接入", icon: IconPlug },
    { to: "/about", label: "关于我们", icon: IconHeart },
    { to: "/changelog", label: "更新日志", icon: IconHistory },
    { to: "/feedback", label: "问题反馈", icon: IconMessage },
  ];

  const renderLinks = (items: typeof evsirLinks) => items.map((item) => {
    const Icon = item.icon;
    const className = "inline-flex min-w-0 items-center gap-0.5 whitespace-nowrap text-[11px] text-ink-3 transition-colors hover:text-ink lg:gap-1.5 lg:text-[11.5px]";
    return item.external ? (
      <a key={item.to} href={item.to} target="_blank" rel="noopener noreferrer" className={className}>
        <Icon size={12} className="shrink-0 lg:size-[13px]" />{item.label}
      </a>
    ) : (
      <Link key={item.to} to={item.to} className={className}>
        <Icon size={12} className="shrink-0 lg:size-[13px]" />{item.label}
      </Link>
    );
  });

  return (
    <footer className="border-t border-line py-6 text-[11.5px] text-ink-4">
      <div className="grid gap-6 sm:grid-cols-[minmax(160px,0.8fr)_minmax(0,2fr)] sm:gap-10">
        <div className="sm:pt-0.5">
          <Wordmark size={24} className="text-ink" />
          <p className="mt-1.5">{SITE.footerNote}</p>
          <p className="mt-2 text-[10.5px]">© 2026 电仕 EVSir · 汽车与新能源科技情报分析平台</p>
        </div>
        <nav aria-label="页脚导航" className="grid w-full max-w-[720px] grid-cols-4 content-start gap-x-0 gap-y-3 sm:w-[500px] sm:max-w-full sm:justify-self-end lg:grid-cols-2 lg:gap-x-12 lg:gap-y-1.5">
          {renderLinks([...evsirLinks, ...moreLinks])}
        </nav>
      </div>
    </footer>
  );
}

/** Sidebar, main column and phone tab bar around a page (or an error). */
function SiteShell({ changelogVersion, children }: { changelogVersion: string | null; children: ReactNode }) {
  const navigation = useNavigation();
  return (
    <div className="evsir-shell flex min-h-dvh bg-bg text-ink">
      <NavigationProgress active={navigation.state === "loading"} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-control focus:bg-surface focus:px-3 focus:py-2">
        跳到正文
      </a>
      <Sidebar changelogVersion={changelogVersion} />
      {/* Mobile shell (≤ 960px): one centred column, the tab bar below. Desktop: the page fills the main area
          up to the list width (--page-max-wide), centred beyond it. */}
      <main id="main" className="flex min-h-dvh min-w-0 flex-1 flex-col pb-[calc(72px+env(safe-area-inset-bottom))] lg:px-7 lg:pb-0 lg:pt-6">
        <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col px-4 lg:max-w-[var(--page-max-wide)] lg:px-0">
          <SiteHeader />
          {children}
          <div className="mt-auto pt-12">
            <SiteFooter />
          </div>
        </div>
      </main>
      <MobileTabBar changelogVersion={changelogVersion} />
      <BackToTop />
    </div>
  );
}

export default function App() {
  const meta = useLoaderData<typeof loader>();
  useHydratedFlag();
  const { pathname } = useLocation();
  // The admin has its own chrome.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return <Outlet />;
  // EVSir's sign-in and sign-up pages are standalone split-screen flows, outside the site shell.
  if (pathname === "/sign-in" || pathname === "/sign-up") return <Outlet />;
  return (
    <ReaderProvider>
      <SiteShell changelogVersion={meta.changelogVersion}>
        <Outlet />
      </SiteShell>
    </ReaderProvider>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const site = useRouteLoaderData<typeof loader>("root");
  const { pathname } = useLocation();
  const status = isRouteErrorResponse(error) ? error.status : 500;
  const notFound = status === 404;
  const body = (
    <div className="flex min-h-[70vh] items-center justify-center px-2 py-16">
      <div className="max-w-sm text-center">
        <RingMark className="mx-auto mb-5 size-10 text-accent" />
        <div className="mono text-[12px] text-ink-4">{status}</div>
        <h1 className="mt-1.5 text-[20px] font-bold text-ink">{notFound ? "这里没有内容" : "暂时无法加载"}</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink-3">
          {notFound ? "你访问的页面不存在，或内容已不再公开。" : "服务暂时繁忙，请稍后再试。已经加载过的内容不受影响。"}
        </p>
        <div className="mt-6 flex justify-center gap-2.5">
          <Link to="/" className={buttonClass("primary")}>
            回到精选
          </Link>
          <Link to="/all" className={buttonClass("secondary")}>
            浏览全部动态
          </Link>
        </div>
      </div>
    </div>
  );
  // Admin errors stay inside the admin's own chrome.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return body;
  if (pathname === "/sign-in" || pathname === "/sign-up") return body;
  return <ReaderProvider><SiteShell changelogVersion={site?.changelogVersion ?? null}>{body}</SiteShell></ReaderProvider>;
}
