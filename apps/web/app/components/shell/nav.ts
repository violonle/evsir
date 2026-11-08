// One navigation model for the desktop rail, mobile tabs and mobile "更多" page.
import { CATEGORIES } from "@evsir/industry/taxonomy";
import type { ReactNode } from "react";
import {
  IconApps,
  IconBrain,
  IconBolt,
  IconCar,
  IconChart,
  IconCircleDollar,
  IconCpu,
  IconDoc,
  IconFlame,
  IconGauge,
  IconGrid,
  IconList,
  IconMessage,
  IconPhone,
  IconSparkles,
} from "../icons";

export interface NavItem {
  to: string;
  label: string;
  icon: (p: { size?: number }) => ReactNode;
  /** Match the path exactly (the home page). */
  end?: boolean;
  /** Shows the unread dot while the changelog has news. */
  changelog?: boolean;
}

export const SIDEBAR: Array<{ title: string; items: NavItem[]; icon?: NavItem["icon"] }> = [
  {
    title: "情报",
    items: [
      { to: "/", label: "精选", icon: IconBolt, end: true },
      { to: "/all", label: "全部", icon: IconList },
      { to: "/all?channel=social", label: "社交媒体", icon: IconMessage },
      { to: "/hot", label: "热点", icon: IconFlame },
      { to: "/daily", label: "日报", icon: IconDoc },
      { to: "/graph", label: "图谱/脉络", icon: IconGrid },
      { to: "/trending", label: "信号/趋势", icon: IconChart },
      { to: "/intelligence", label: "AI 分析", icon: IconSparkles },
    ],
  },
  {
    title: "话题领域",
    icon: IconChart,
    items: CATEGORIES.map((category) => ({
      to: `/all?category=${category.key}`,
      label: category.label,
      icon: ({
        industry_economy: IconCircleDollar,
        vehicle_news: IconCar,
        smart_driving_cabin: IconCpu,
        powertrain_chassis: IconGauge,
        digital_it: IconPhone,
        ai: IconBrain,
      } as const)[category.key],
    })),
  },
];

export const TABBAR: NavItem[] = [
  { to: "/", label: "精选", icon: IconBolt, end: true },
  { to: "/hot", label: "热点", icon: IconFlame },
  { to: "/all", label: "全部", icon: IconList },
  { to: "/daily", label: "日报", icon: IconDoc },
  { to: "/more", label: "更多", icon: IconApps, changelog: true },
];

/** Pages reached from the mobile "更多" tab keep that tab highlighted. */
export const MORE_PATHS = ["/more", "/graph", "/threads", "/topics", "/trending", "/trends", "/intelligence", "/agent", "/about", "/changelog", "/feedback", "/terms", "/privacy", "/settings", "/watchlists"];

export function tabIsActive(item: NavItem, pathname: string, search = ""): boolean {
  const [path, query] = item.to.split("?", 2);
  if (item.end) return pathname === path;
  if (path === "/more") return MORE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (item.to === "/all" && new URLSearchParams(search).get("channel") === "social") return false;
  if (path === "/daily") return /^\/(daily|weekly|monthly)(\/|$)/.test(pathname);
  if (query) {
    const expected = new URLSearchParams(query);
    const current = new URLSearchParams(search);
    return pathname === path && [...expected].every(([key, value]) => current.get(key) === value);
  }
  return pathname === path || pathname.startsWith(`${path}/`);
}
