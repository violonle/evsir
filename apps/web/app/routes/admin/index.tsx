import { SITE } from "@evsir/industry/site";
import { Link } from "react-router";
import type { Route } from "./+types/index";
import { adminGet } from "../../lib/admin.server";
import { ago, bj, num } from "../../features/admin/format";
import {
  Activity,
  ArrowUpRight,
  Brain,
  CheckCircle2,
  Clock,
  Calendar,
  Cpu,
  FileText,
  History,
  Layers,
  Network,
  Radio,
  Share2,
  Sliders,
  TrendingUp,
  UserCheck,
  Users,
  AlertTriangle,
  XCircle,
} from "lucide-react";
import { AdminBadge } from "../../components/ui/admin-badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { cn } from "../../lib/utils";

interface DashboardData {
  sources: { total: number; enabled: number; failing: number; degraded: number };
  content: {
    counts: Record<"all" | "selected" | "review" | "draft" | "headline" | "new" | "analyzed" | "skipped" | "failed" | "blocked", number>;
  };
  runs: {
    checkedAt: string;
    processes: Array<{ role: string; pid: number; host: string; startedAt: string; at: string; alive: boolean }>;
    queues: Array<{ name: string; state: string; n: number; oldest: string }>;
    jobs: Array<{ job: string; status: string; failed_24h: number; runs_24h: number; started_at: string }>;
    receipts: { counts: Record<string, number>; issues: unknown[] };
    deliveries: Array<{ status: string }>;
  };
  settings: {
    budgets: Array<{ service: string; per_day: number; used_day: number }>;
  };
  audit: {
    rows: Array<{ id: number; action: string; actor: string; subject: string; reason: string | null; created_at: string }>;
  };
}

export async function loader({ request }: Route.LoaderArgs) {
  const [sources, content, runs, settings, audit] = await Promise.all([
    adminGet<DashboardData["sources"]>(request, "/api/admin/sources?limit=1").then((r: any) => r.totals).catch(() => ({ total: 0, enabled: 0, failing: 0, degraded: 0 })),
    adminGet<DashboardData["content"]>(request, "/api/admin/content?limit=1").catch(() => ({ counts: {} as any })),
    adminGet<DashboardData["runs"]>(request, "/api/admin/runs").catch(() => ({ checkedAt: new Date().toISOString(), processes: [], queues: [], jobs: [], receipts: { counts: {}, issues: [] }, deliveries: [] })),
    adminGet<DashboardData["settings"]>(request, "/api/admin/settings").catch(() => ({ budgets: [] })),
    adminGet<DashboardData["audit"]>(request, "/api/admin/audit?limit=6").catch(() => ({ rows: [] })),
  ]);

  return { sources, content, runs, settings, audit };
}

export const meta: Route.MetaFunction = () => [{ title: `控制台大盘 · ${SITE.name} 后台` }];

export default function AdminDashboard({ loaderData }: Route.ComponentProps) {
  const { sources, content, runs, settings, audit } = loaderData;

  const worker = runs.processes.find((p) => p.role === "worker");
  const queuedCount = runs.queues.filter((q) => q.state !== "active").reduce((acc, q) => acc + q.n, 0);
  const failingJobs = runs.jobs.filter((j) => j.status === "failed");

  return (
    <div className="space-y-6">
      {/* 页面顶栏 Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">控制台大盘</h2>
          <p className="text-sm text-muted-foreground mt-1">
            实时查看 AI 处理流水线、信源采集健康度与系统核心运行态势 · 检查于 {bj(runs.checkedAt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="default" size="sm" to="/admin/articles?scope=review">
            审核待定内容 {content.counts.review ? `(${content.counts.review})` : ""}
          </Button>
          <Button variant="outline" size="sm" to="/admin/runs#queues">
            实时任务队列
          </Button>
        </div>
      </div>

      {/* 顶部 4 维 KPI 统计指标卡片 (Shadcn style cards) */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {/* 卡片 1: Worker 状态 */}
        <Card className="shadow-2xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              后台 Worker 节点
            </CardTitle>
            <Activity className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <span className={cn("size-2 rounded-full", worker?.alive ? "bg-emerald-500 animate-pulse" : "bg-destructive")} />
              <div className="text-xl font-bold tracking-tight text-foreground">
                {worker ? (worker.alive ? "运行中 (健康)" : "心跳中断") : "无心跳"}
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-1.5 truncate">
              {worker ? `${worker.host} · 心跳 ${ago(worker.at)}` : "worker 服务未上线"}
            </p>
          </CardContent>
        </Card>

        {/* 卡片 2: 内容池流转 */}
        <Card className="shadow-2xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              内容待处理池
            </CardTitle>
            <Layers className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold tracking-tight text-foreground">
              {num(content.counts.review || 0)} <span className="text-xs font-normal text-muted-foreground">待审 /</span> {num(content.counts.new || 0)} <span className="text-xs font-normal text-muted-foreground">待析</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">
              已精选发布 {num(content.counts.selected || 0)} 篇 (总收录 {num(content.counts.all || 0)})
            </p>
          </CardContent>
        </Card>

        {/* 卡片 3: 信源监控可用率 */}
        <Card className="shadow-2xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              信源整体可用率
            </CardTitle>
            <Radio className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <div className="text-xl font-bold tracking-tight text-foreground">
                {sources.total > 0 ? `${Math.round(((sources.enabled - sources.failing) / sources.total) * 100)}%` : "100%"}
              </div>
              {sources.failing > 0 ? (
                <AdminBadge variant="destructive" className="h-5 px-1.5 text-[10px]">{sources.failing} 故障</AdminBadge>
              ) : (
                <AdminBadge variant="success" className="h-5 px-1.5 text-[10px]">正常</AdminBadge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">
              {sources.enabled} 启用 / {sources.total} 总监测源
            </p>
          </CardContent>
        </Card>

        {/* 卡片 4: 任务队列积压 */}
        <Card className="shadow-2xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              待处理队列任务
            </CardTitle>
            <Clock className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold tracking-tight text-foreground">
              {num(queuedCount)}
            </div>
            <p className="text-xs text-muted-foreground mt-1.5 truncate">
              {failingJobs.length ? `${failingJobs.length} 个定时任务失败` : "定时任务运行平稳"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 主面板：左侧漏斗与预算 + 右侧快捷入口与审计 */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-7">
        {/* 左侧 4 列：内容漏斗态势 + 预算熔断 */}
        <div className="space-y-6 lg:col-span-4">
          {/* 内容漏斗看板 */}
          <Card className="shadow-2xs">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold">内容处理与漏斗流转</CardTitle>
                <CardDescription className="text-xs mt-1">自动化爬取、模型预筛与精选发布漏斗</CardDescription>
              </div>
              <Button variant="ghost" size="sm" to="/admin/articles" className="text-xs">
                管理内容 <ArrowUpRight className="ml-1 size-3.5" />
              </Button>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-border bg-card p-3 shadow-2xs">
                  <div className="text-xs text-muted-foreground">全部收录</div>
                  <div className="mt-1 text-xl font-bold tracking-tight text-foreground">{num(content.counts.all || 0)}</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">自动化采集</div>
                </div>
                <div className="rounded-lg border border-border bg-card p-3 shadow-2xs">
                  <div className="text-xs text-muted-foreground">AI 分析完成</div>
                  <div className="mt-1 text-xl font-bold tracking-tight text-foreground">{num(content.counts.analyzed || 0)}</div>
                  <div className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">评分与结构抽取</div>
                </div>
                <div className="rounded-lg border border-border bg-card p-3 shadow-2xs">
                  <div className="text-xs text-muted-foreground">人工审核待定</div>
                  <div className="mt-1 text-xl font-bold tracking-tight text-amber-600 dark:text-amber-400">{num(content.counts.review || 0)}</div>
                  <div className="mt-1 text-[11px] text-amber-600/80">处于临界分数区间</div>
                </div>
                <div className="rounded-lg border border-border bg-card p-3 shadow-2xs">
                  <div className="text-xs text-muted-foreground">公开发布精选</div>
                  <div className="mt-1 text-xl font-bold tracking-tight text-primary">{num(content.counts.selected || 0)}</div>
                  <div className="mt-1 text-[11px] text-primary/80">前台可见文章</div>
                </div>
              </div>

              {content.counts.all > 0 && (
                <div className="mt-5 space-y-2 pt-2 border-t border-border">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span className="font-medium">精选转化率</span>
                    <span className="font-mono font-semibold text-foreground">
                      {((content.counts.selected / content.counts.all) * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-secondary flex">
                    <div
                      style={{ width: `${Math.min(100, (content.counts.selected / content.counts.all) * 100)}%` }}
                      className="bg-primary transition-all duration-500"
                    />
                    <div
                      style={{ width: `${Math.min(100, (content.counts.review / content.counts.all) * 100)}%` }}
                      className="bg-amber-500 transition-all duration-500"
                    />
                    <div
                      style={{ width: `${Math.min(100, (content.counts.analyzed / content.counts.all) * 100)}%` }}
                      className="bg-muted-foreground/30 transition-all duration-500"
                    />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* 预算熔断看板 */}
          <Card className="shadow-2xs">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold">服务预算与调用熔断监控</CardTitle>
                <CardDescription className="text-xs mt-1">第三方 API 与模型付费请求安全上限</CardDescription>
              </div>
              <Button variant="ghost" size="sm" to="/admin/settings" className="text-xs">
                预算配置 <ArrowUpRight className="ml-1 size-3.5" />
              </Button>
            </CardHeader>
            <CardContent>
              {settings.budgets.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">暂未配置服务预算配额</div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {settings.budgets.map((b) => {
                    const pct = b.per_day > 0 ? Math.min(100, Math.round((b.used_day / b.per_day) * 100)) : 0;
                    const isHigh = pct >= 85;
                    const isMedium = pct >= 60;
                    return (
                      <div key={b.service} className="rounded-lg border border-border bg-card p-3 shadow-2xs space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold text-foreground">{b.service}</span>
                          <span className={cn("font-semibold font-mono", isHigh ? "text-destructive" : isMedium ? "text-amber-500" : "text-emerald-500")}>
                            {pct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                          <div
                            style={{ width: `${pct}%` }}
                            className={cn(
                              "h-full rounded-full transition-all duration-300",
                              isHigh ? "bg-destructive" : isMedium ? "bg-amber-500" : "bg-emerald-500"
                            )}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>今日已用: {num(b.used_day)}</span>
                          <span>上限: {num(b.per_day)}/天</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* 右侧 3 列：快捷操作与最新审计 */}
        <div className="space-y-6 lg:col-span-3">
          {/* 快捷操作入口 */}
          <Card className="shadow-2xs">
            <CardHeader>
              <CardTitle className="text-base font-semibold">快速操作入口</CardTitle>
              <CardDescription className="text-xs">高频管理任务直达</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <Link
                  to="/admin/sources/new"
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 p-2.5 font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  <Radio className="size-4 text-primary shrink-0" />
                  <span className="truncate">新增信源</span>
                </Link>
                <Link
                  to="/admin/daily"
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 p-2.5 font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  <Calendar className="size-4 text-primary shrink-0" />
                  <span className="truncate">日报编排</span>
                </Link>
                <Link
                  to="/admin/models"
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 p-2.5 font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  <Cpu className="size-4 text-primary shrink-0" />
                  <span className="truncate">模型能力配置</span>
                </Link>
                <Link
                  to="/admin/graph-threads"
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 p-2.5 font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  <Network className="size-4 text-primary shrink-0" />
                  <span className="truncate">实体图谱</span>
                </Link>
                <Link
                  to="/admin/trends"
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 p-2.5 font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  <TrendingUp className="size-4 text-primary shrink-0" />
                  <span className="truncate">行业趋势</span>
                </Link>
                <Link
                  to="/admin/members"
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/40 p-2.5 font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  <UserCheck className="size-4 text-primary shrink-0" />
                  <span className="truncate">会员与订阅</span>
                </Link>
              </div>
            </CardContent>
          </Card>

          {/* 最新审计操作记录 */}
          <Card className="shadow-2xs">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold">最近审计记录</CardTitle>
                <CardDescription className="text-xs">系统操作流水与追踪</CardDescription>
              </div>
              <Button variant="ghost" size="sm" to="/admin/audit" className="text-xs">
                查看全部 <ArrowUpRight className="ml-1 size-3.5" />
              </Button>
            </CardHeader>
            <CardContent>
              {audit.rows.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">暂无审计操作</div>
              ) : (
                <div className="divide-y divide-border/60">
                  {audit.rows.map((row) => (
                    <div key={row.id} className="py-2.5 first:pt-0 last:pb-0 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-foreground truncate">{row.action}</span>
                        <span className="text-[11px] text-muted-foreground font-mono">{ago(row.created_at)}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="truncate max-w-[170px]">{row.subject}</span>
                        <span className="shrink-0">{row.actor}</span>
                      </div>
                      {row.reason && (
                        <div className="text-[11px] text-muted-foreground/80 truncate italic">
                          原因: {row.reason}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
