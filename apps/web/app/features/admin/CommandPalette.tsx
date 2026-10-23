import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
  LayoutDashboard,
  FileText,
  Grid,
  Tags,
  Calendar,
  Users,
  Network,
  TrendingUp,
  Brain,
  Activity,
  UserCheck,
  CreditCard,
  Radio,
  MessageSquare,
  Cpu,
  Sliders,
  History,
  Search,
  X,
  CornerDownLeft,
  type LucideIcon,
} from "lucide-react";

export interface CommandItem {
  id: string;
  title: string;
  category: string;
  to: string;
  keywords?: string[];
  icon: LucideIcon;
}

export const ADMIN_COMMANDS: CommandItem[] = [
  // 核心大盘
  { id: "dash", title: "控制台大盘", category: "概览", to: "/admin", keywords: ["dashboard", "home", "shouye", "dapan", "zonglan"], icon: LayoutDashboard },

  // 内容与情报
  { id: "articles", title: "内容管理", category: "内容与情报", to: "/admin/articles", keywords: ["wenzhang", "content", "news", "shenhe"], icon: FileText },
  { id: "categories", title: "分类管理", category: "内容与情报", to: "/admin/categories", keywords: ["fenlei", "category"], icon: Grid },
  { id: "tags", title: "标签管理", category: "内容与情报", to: "/admin/tags", keywords: ["biaoqian", "tags", "topics"], icon: Tags },
  { id: "daily", title: "日报管理", category: "内容与情报", to: "/admin/daily", keywords: ["ribao", "daily", "report"], icon: Calendar },
  { id: "entities", title: "实体管理", category: "内容与情报", to: "/admin/entities", keywords: ["shiti", "entity", "company", "product"], icon: Users },
  { id: "graph-threads", title: "图谱与脉络", category: "内容与情报", to: "/admin/graph-threads", keywords: ["tupu", "mailuo", "graph", "threads"], icon: Network },
  { id: "trends", title: "趋势管理", category: "内容与情报", to: "/admin/trends", keywords: ["qushi", "trends"], icon: TrendingUp },
  { id: "analyst", title: "分析师查询", category: "内容与情报", to: "/admin/analyst", keywords: ["fenxishi", "ai", "chat", "qa"], icon: Brain },

  // 运营管理
  { id: "runs", title: "运行总览", category: "运营管理", to: "/admin/runs", keywords: ["yunxing", "worker", "status"], icon: Activity },
  { id: "runs-queues", title: "任务队列与回执", category: "运营管理", to: "/admin/runs#queues", keywords: ["duilie", "queues", "receipts"], icon: Activity },
  { id: "members", title: "会员管理", category: "运营管理", to: "/admin/members", keywords: ["huiyuan", "members", "users"], icon: UserCheck },
  { id: "subscriptions", title: "订阅方案", category: "运营管理", to: "/admin/subscriptions", keywords: ["dingyue", "plans", "prices"], icon: CreditCard },
  { id: "sources", title: "信源监测", category: "运营管理", to: "/admin/sources", keywords: ["xinyuan", "sources", "rss", "crawler"], icon: Radio },
  { id: "sources-new", title: "新建信源", category: "运营管理", to: "/admin/sources/new", keywords: ["xinjian", "add source"], icon: Radio },
  { id: "feedback", title: "提报反馈", category: "运营管理", to: "/admin/feedback", keywords: ["fankui", "feedback", "error", "report"], icon: MessageSquare },

  // 系统配置
  { id: "models", title: "模型配置与调用", category: "系统配置", to: "/admin/models", keywords: ["moxing", "llm", "capability"], icon: Cpu },
  { id: "model-catalog", title: "供应商与模型目录", category: "系统配置", to: "/admin/models/catalog", keywords: ["gongyingshang", "providers", "api key"], icon: Sliders },
  { id: "models-eval", title: "SelectBench 评测", category: "系统配置", to: "/admin/models/evaluation", keywords: ["pingce", "eval", "benchmark"], icon: Brain },
  { id: "settings", title: "系统设置与预算熔断", category: "系统配置", to: "/admin/settings", keywords: ["shezhi", "settings", "budget", "threshold"], icon: Sliders },
  { id: "audit", title: "审计记录", category: "系统配置", to: "/admin/audit", keywords: ["shenji", "audit", "log", "history"], icon: History },
];

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const filtered = ADMIN_COMMANDS.filter((cmd) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase().trim();
    return (
      cmd.title.toLowerCase().includes(q) ||
      cmd.category.toLowerCase().includes(q) ||
      cmd.to.toLowerCase().includes(q) ||
      cmd.keywords?.some((k) => k.toLowerCase().includes(q))
    );
  });

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filtered.length) % Math.max(1, filtered.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[selectedIndex];
      if (target) {
        onClose();
        navigate(target.to);
      }
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-28">
      {/* 遮罩 */}
      <div
        className="fixed inset-0 bg-background/80 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Shadcn CommandDialog 容器 */}
      <div className="relative w-full max-w-lg rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl overflow-hidden ring-1 ring-border/50 animate-in fade-in-0 zoom-in-95 duration-150">
        <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="搜索功能模块或输入关键词 (⌘+K)..."
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">没有找到匹配的功能模块</div>
          ) : (
            filtered.map((cmd, idx) => {
              const active = idx === selectedIndex;
              const Icon = cmd.icon;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    onClose();
                    navigate(cmd.to);
                  }}
                  className={`w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                    active ? "bg-accent text-accent-foreground font-medium" : "text-foreground hover:bg-muted/80"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className={`size-4 shrink-0 ${active ? "text-accent-foreground" : "text-muted-foreground"}`} />
                    <span className="truncate">{cmd.title}</span>
                    <span className="text-xs text-muted-foreground">({cmd.category})</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono text-xs text-muted-foreground">{cmd.to}</span>
                    {active && <CornerDownLeft className="size-3 text-accent-foreground" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-muted/40 px-3.5 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="rounded bg-background px-1.5 py-0.5 font-mono border border-border shadow-2xs">↑</kbd>
              <kbd className="ml-1 rounded bg-background px-1.5 py-0.5 font-mono border border-border shadow-2xs">↓</kbd> 切换
            </span>
            <span>
              <kbd className="rounded bg-background px-1.5 py-0.5 font-mono border border-border shadow-2xs">↵</kbd> 跳转
            </span>
          </div>
          <span>按 <kbd className="rounded bg-background px-1.5 py-0.5 font-mono border border-border shadow-2xs">ESC</kbd> 退出</span>
        </div>
      </div>
    </div>
  );
}
