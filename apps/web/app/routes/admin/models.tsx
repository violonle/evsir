import { SITE } from "@evsir/industry/site";
import { useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/models";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, money, num } from "../../features/admin/format";
import { Button } from "../../components/ui/button";
import { AdminBadge } from "../../components/ui/admin-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { DataTable, Empty, FilterChips, ReasonDialog } from "../../features/admin/ui";
import { ModelWorkspaceNav } from "../../features/admin/ModelWorkspaceNav";
import { Cpu, Check, Sliders, ExternalLink, Sparkles, Layers } from "lucide-react";
import { cn } from "../../lib/utils";

interface Usage {
  purpose: string;
  model: string | null;
  promptVersion: string | null;
  calls: number;
  ok: number;
  failed: number;
  unknown: number;
  p50: number | null;
  p95: number | null;
  tokensIn: number;
  tokensOut: number;
  actualCost: number | null;
  currency: string | null;
  estimate: { amount: number; currency: string } | null;
}

interface CapabilityItem {
  key: string;
  label: string;
  defaultModel: string;
  vision: boolean;
  current: { model: string; source: "admin" | "default"; configured: boolean };
  usage: Usage[];
}

interface ChoiceItem {
  key: string;
  service: string;
  provider: string;
  vision: boolean;
  configured: boolean;
}

interface Models {
  days: number;
  capabilities: CapabilityItem[];
  choices: ChoiceItem[];
  history: Array<{ at: string; actor: string; subject: string; reason: string | null; before: { model: string; source: string } | null; after: { model: string; source: string } | null }>;
  benches: Array<{ id: string; label: string; sample_size: number; prompt_version: string | null; models: string[]; created_at: string }>;
}

export async function loader({ request }: Route.LoaderArgs) {
  const days = new URL(request.url).searchParams.get("days") ?? "7";
  return adminGet<Models>(request, `/api/admin/models?days=${encodeURIComponent(days)}`);
}

export const meta: Route.MetaFunction = () => [{ title: `模型配置与调用 · ${SITE.name} 后台` }];

export default function ModelsAdmin({ loaderData: m }: Route.ComponentProps) {
  const { run, pending } = useAdminAction();

  // 当前正在配置的模型对象
  const [activeModel, setActiveModel] = useState<ChoiceItem | null>(null);
  // 当前多选的功能 capability keys
  const [selectedCaps, setSelectedCaps] = useState<string[]>([]);

  // 打开批量配置弹窗
  const openModelConfig = (model: ChoiceItem) => {
    setActiveModel(model);
    const assigned = m.capabilities.filter((c) => c.current.model === model.key).map((c) => c.key);
    setSelectedCaps(assigned);
  };

  // 切换单项能力的选中态
  const toggleCap = (capKey: string) => {
    setSelectedCaps((prev) =>
      prev.includes(capKey) ? prev.filter((k) => k !== capKey) : [...prev, capKey]
    );
  };

  const selectAll = () => {
    const validKeys = m.capabilities
      .filter((c) => !c.vision || activeModel?.vision)
      .map((c) => c.key);
    setSelectedCaps(validKeys);
  };

  const clearAll = () => {
    setSelectedCaps([]);
  };

  // 统计每个模型的绑定情况与汇总用量
  const modelStats = m.choices.map((choice) => {
    const assignedCaps = m.capabilities.filter((c) => c.current.model === choice.key);
    const usages = m.capabilities.flatMap((c) => c.usage.filter((u) => u.model === choice.key));
    const totalCalls = usages.reduce((acc, u) => acc + u.calls, 0);
    const totalOk = usages.reduce((acc, u) => acc + u.ok, 0);
    const totalTokensIn = usages.reduce((acc, u) => acc + u.tokensIn, 0);
    const totalTokensOut = usages.reduce((acc, u) => acc + u.tokensOut, 0);
    const cost = usages.reduce((acc, u) => acc + (u.actualCost ?? u.estimate?.amount ?? 0), 0);
    const currency = usages.find((u) => u.currency || u.estimate?.currency)?.currency || "CNY";

    return {
      ...choice,
      assignedCaps,
      totalCalls,
      successRate: totalCalls > 0 ? totalOk / totalCalls : null,
      totalTokens: totalTokensIn + totalTokensOut,
      cost,
      currency,
    };
  });

  return (
    <div className="space-y-6">
      {/* 页面顶栏 Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">模型配置与调用</h2>
          <p className="text-sm text-muted-foreground mt-1">
            以开放模型为中心直接分配业务能力（精选预筛、评分抽取、日报撰写、公告监控等），一键批量配置生效。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <FilterChips param="days" options={[{ value: "1", label: "24 小时" }, { value: "", label: "7 天" }, { value: "30", label: "30 天" }]} />
          <Button variant="outline" size="sm" to="/admin/models/catalog">
            <Sliders className="size-3.5 mr-1.5" /> 供应商与模型目录
          </Button>
        </div>
      </div>

      <ModelWorkspaceNav />

      {/* 已开放模型卡片列表 (Shadcn cards) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <div className="text-sm font-semibold text-foreground flex items-center gap-2">
            <span>已开放模型列表</span>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-mono font-medium text-muted-foreground">
              {modelStats.length}
            </span>
          </div>
          <span className="text-xs text-muted-foreground">支持对单个模型一次性勾选多项功能</span>
        </div>

        <div className="grid gap-3.5">
          {modelStats.map((item) => {
            const hasAssigned = item.assignedCaps.length > 0;
            return (
              <Card key={item.key} className="shadow-2xs transition-all hover:border-foreground/20">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    {/* 模型主体信息 */}
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-base font-bold text-foreground tracking-tight">{item.key}</span>
                        {item.configured ? (
                          <AdminBadge variant="success" className="text-[10px] font-mono">
                            {item.provider} · {item.service}
                          </AdminBadge>
                        ) : (
                          <AdminBadge variant="destructive" className="text-[10px]">
                            {item.provider} · 未配置 Key
                          </AdminBadge>
                        )}
                        {item.vision && (
                          <AdminBadge variant="secondary" className="text-[10px]">
                            <Sparkles className="size-3 mr-1 text-primary" /> 多模态视觉
                          </AdminBadge>
                        )}
                      </div>

                      {/* 已承担的功能 Tags */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <Layers className="size-3.5" /> 承担功能:
                        </span>
                        {hasAssigned ? (
                          item.assignedCaps.map((cap) => (
                            <span
                              key={cap.key}
                              className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary border border-primary/20"
                            >
                              {cap.label.split("（")[0]}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-muted-foreground/70 italic">未分配任何任务</span>
                        )}
                      </div>
                    </div>

                    {/* 指标数据与配置操作按钮 */}
                    <div className="flex shrink-0 items-center justify-between sm:justify-end gap-5 border-t border-border pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
                      <div className="flex items-center gap-4 text-right">
                        <div>
                          <div className="text-[10px] text-muted-foreground uppercase font-medium">调用量</div>
                          <div className="font-mono text-sm font-bold text-foreground">{num(item.totalCalls)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-muted-foreground uppercase font-medium">成功率</div>
                          <div className={cn("font-mono text-sm font-bold", item.successRate !== null && item.successRate < 0.95 ? "text-destructive" : "text-foreground")}>
                            {item.successRate !== null ? `${(item.successRate * 100).toFixed(1)}%` : "—"}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-muted-foreground uppercase font-medium">估算费用</div>
                          <div className="font-mono text-sm font-semibold text-muted-foreground">
                            {item.cost > 0 ? money(item.cost, item.currency) : "—"}
                          </div>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant={hasAssigned ? "default" : "outline"}
                        disabled={!item.configured}
                        onClick={() => openModelConfig(item)}
                        className="cursor-pointer"
                      >
                        配置功能
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* 辅助区域：审计与评测 */}
      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <Card className="shadow-2xs">
          <CardHeader>
            <CardTitle className="text-base font-semibold">模型切换与配置审计</CardTitle>
            <CardDescription className="text-xs">记录各能力模型的切换与批量绑定历史</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {m.history.length ? (
              <DataTable
                dense
                minWidth="520px"
                rows={m.history}
                rowKey={(h) => `${h.at}|${h.subject}|${h.actor}`}
                columns={[
                  {
                    key: "t",
                    label: "时间 / 操作人",
                    className: "w-36",
                    render: (h) => (
                      <div className="space-y-0.5">
                        <div className="font-mono text-xs text-foreground whitespace-nowrap">{bj(h.at, true)}</div>
                        <div className="text-[11px] text-muted-foreground truncate" title={h.actor}>
                          <span className="text-muted-foreground/60">操作人:</span> {h.actor}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: "c",
                    label: "能力对象",
                    className: "w-36",
                    render: (h) => {
                      const capKey = h.subject.replace(/^capability:/, "");
                      const capObj = m.capabilities.find((c) => c.key === capKey);
                      const friendlyName = capObj ? capObj.label.split("（")[0] : h.subject;
                      return (
                        <div className="space-y-0.5">
                          <div className="font-semibold text-xs text-foreground truncate" title={friendlyName}>
                            {friendlyName}
                          </div>
                          <div className="font-mono text-[10.5px] text-muted-foreground/80 truncate" title={h.subject}>
                            {h.subject}
                          </div>
                        </div>
                      );
                    },
                  },
                  {
                    key: "m",
                    label: "模型变更与原因",
                    className: "min-w-[220px]",
                    render: (h) => {
                      const parseCfg = (v: any) => {
                        if (!v) return null;
                        if (typeof v === "object") return v;
                        try {
                          return JSON.parse(v);
                        } catch {
                          return { model: String(v) };
                        }
                      };
                      const b = parseCfg(h.before);
                      const a = parseCfg(h.after);
                      const bModel = b?.model;
                      const aModel = a?.model;

                      return (
                        <div className="space-y-1.5 py-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground border border-border">
                              {bModel || "默认"}
                            </span>
                            <span className="text-muted-foreground/60 text-xs">→</span>
                            <span className="inline-flex items-center rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary border border-primary/20">
                              {aModel || "未分配"}
                            </span>
                          </div>
                          {h.reason && (
                            <div className="text-[11px] text-muted-foreground/90 break-words leading-relaxed" title={h.reason}>
                              <span className="text-muted-foreground/60">原因: </span>
                              {h.reason}
                            </div>
                          )}
                        </div>
                      );
                    },
                  },
                ]}
              />
            ) : (
              <Empty>暂无后台切换记录</Empty>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-2xs">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-semibold">近期评测（SelectBench）</CardTitle>
              <CardDescription className="text-xs">批量同题金标跑分结果</CardDescription>
            </div>
            <Button variant="ghost" size="sm" to="/admin/models/evaluation" className="text-xs">
              全部评测
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {m.benches.length ? (
              <DataTable
                dense
                minWidth="440px"
                rows={m.benches}
                rowKey={(b) => b.id}
                columns={[
                  { key: "l", label: "运行", render: (b) => <Link to={`/admin/models/evaluation/${b.id}`} className="font-medium text-foreground hover:underline">{b.label}</Link> },
                  { key: "m", label: "模型", render: (b) => <span className="font-mono text-[11px] text-muted-foreground break-all">{b.models.join("、")}</span> },
                  { key: "n", label: "样本", align: "right", className: "w-16", render: (b) => num(b.sample_size) },
                  { key: "at", label: "时间", className: "w-32", render: (b) => <span className="num whitespace-nowrap text-xs">{bj(b.created_at)}</span> },
                ]}
              />
            ) : (
              <Empty>还没有导入对比运行</Empty>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 弹窗：对单一模型进行功能多选配置 (Shadcn Dialog style) */}
      <ReasonDialog
        open={!!activeModel}
        title={`配置模型功能：${activeModel?.key ?? ""}`}
        description="一次性多选该模型需要承担的业务能力。未勾选的能力若原先由此模型承担将恢复默认；已勾选的能力将立刻由该模型接管。"
        confirmLabel="确认分配"
        busy={pending === "batch-assign"}
        onClose={() => setActiveModel(null)}
        onSubmit={async (reason) => {
          if (!activeModel) return false;
          const ok = await run(
            "POST",
            "/api/admin/models/batch-assign",
            {
              model: activeModel.key,
              capabilities: selectedCaps,
              reason,
            },
            { label: "batch-assign", success: `已成功更新「${activeModel.key}」的功能配置` }
          );
          if (ok !== null) {
            setActiveModel(null);
            return true;
          }
          return false;
        }}
      >
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>请勾选要分配给该模型的功能：</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={selectAll}
                className="text-primary hover:underline cursor-pointer font-medium"
              >
                全选适用
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={clearAll}
                className="text-muted-foreground hover:underline cursor-pointer"
              >
                清空
              </button>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto space-y-1.5 rounded-lg border border-border bg-muted/30 p-2.5">
            {m.capabilities.map((cap) => {
              const checked = selectedCaps.includes(cap.key);
              const disabled = cap.vision && !activeModel?.vision;
              const isOtherModel = cap.current.model !== activeModel?.key && cap.current.model;

              return (
                <label
                  key={cap.key}
                  className={cn(
                    "flex items-start gap-3 rounded-md p-2 text-xs transition-colors cursor-pointer border border-transparent",
                    disabled
                      ? "opacity-40 cursor-not-allowed bg-muted/40"
                      : checked
                      ? "bg-accent text-accent-foreground font-semibold border-primary/20 shadow-2xs"
                      : "hover:bg-muted text-foreground"
                  )}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 rounded border-border text-primary focus:ring-primary size-3.5"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggleCap(cap.key)}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span>{cap.label}</span>
                      {cap.vision && <AdminBadge variant="secondary" className="text-[10px] py-0">需视觉</AdminBadge>}
                    </div>
                    {isOtherModel && !checked && (
                      <div className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                        当前由 {cap.current.model} 承担
                      </div>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      </ReasonDialog>
    </div>
  );
}
