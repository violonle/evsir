import { SITE } from "@evsir/industry/site";
import { useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/models";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, money, num } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Empty, Field, FilterChips, ReasonDialog, Select } from "../../features/admin/ui";
import { ModelWorkspaceNav } from "../../features/admin/ModelWorkspaceNav";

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

interface Models {
  days: number;
  capabilities: Array<{ key: string; label: string; defaultModel: string; vision: boolean; current: { model: string; source: "admin" | "default"; configured: boolean }; usage: Usage[] }>;
  choices: Array<{ key: string; service: string; provider: string; vision: boolean; configured: boolean }>;
  history: Array<{ at: string; actor: string; subject: string; reason: string | null; before: { model: string; source: string } | null; after: { model: string; source: string } | null }>;
  benches: Array<{ id: string; label: string; sample_size: number; prompt_version: string | null; models: string[]; created_at: string }>;
}

export async function loader({ request }: Route.LoaderArgs) {
  const days = new URL(request.url).searchParams.get("days") ?? "7";
  return adminGet<Models>(request, `/api/admin/models?days=${encodeURIComponent(days)}`);
}

export const meta: Route.MetaFunction = () => [{ title: `模型与评测 · ${SITE.name} 后台` }];

const SOURCE_LABEL = { admin: "后台切换", default: "能力预设" } as const;
const secs = (ms: number | null) => (ms == null ? "—" : ms >= 10_000 ? `${Math.round(ms / 1000)} s` : `${(ms / 1000).toFixed(1)} s`);

export default function ModelsAdmin({ loaderData: m }: Route.ComponentProps) {
  const { run, pending } = useAdminAction();
  const [target, setTarget] = useState<Models["capabilities"][number] | null>(null);
  const [choice, setChoice] = useState<string>("");
  const labelOf = (key: string) => m.capabilities.find((c) => `capability:${c.key}` === key)?.label ?? key;

  return (
    <AdminPage
      title="模型与评测"
      subtitle="每项能力当前使用的模型、后台切换记录，以及近期成功率、耗时与费用。模型和供应商在“供应商与模型”页管理；切换只影响之后的新任务，已有结果不重算。"
      actions={<FilterChips param="days" options={[{ value: "1", label: "24 小时" }, { value: "", label: "7 天" }, { value: "30", label: "30 天" }]} />}
    >
      <ModelWorkspaceNav />
      <div className="grid gap-5">
        {m.capabilities.map((c) => {
          const total = c.usage.reduce((a, u) => a + u.calls, 0);
          return (
            <Card
              key={c.key}
              title={
                <span className="inline-flex flex-wrap items-center gap-2">
                  {c.label}
                  <span className="font-mono text-[12px] font-normal text-ink-3">{c.current.model}</span>
                  <Badge tone={c.current.source === "admin" ? "accent" : "muted"}>{SOURCE_LABEL[c.current.source]}</Badge>
                  {!c.current.configured && <Badge tone="bad">供应商未配置</Badge>}
                </span>
              }
              right={
                <Button
                  size="sm"
                  onClick={() => {
                    setTarget(c);
                    setChoice(c.current.model);
                  }}
                >
                  切换
                </Button>
              }
              pad={false}
            >
              {c.usage.length ? (
                <DataTable
                  dense
                  minWidth="0"
                  rows={c.usage}
                  rowKey={(u) => `${u.purpose}|${u.model}|${u.promptVersion}`}
                  columns={[
                    {
                      key: "m",
                      label: "模型与用途",
                      render: (u) => (
                        <div className="min-w-0">
                          <div className="font-mono text-[12px] text-ink break-all font-medium">{u.model}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
                            <span className="font-mono">{u.purpose}</span>
                            {u.promptVersion && (
                              <>
                                <span>·</span>
                                <span className="font-mono truncate max-w-[140px]" title={u.promptVersion}>{u.promptVersion}</span>
                              </>
                            )}
                          </div>
                        </div>
                      ),
                    },
                    { key: "c", label: "调用", align: "right", className: "w-16", render: (u) => num(u.calls) },
                    {
                      key: "ok",
                      label: "成功率",
                      align: "right",
                      className: "w-20",
                      render: (u) => {
                        const rate = u.calls ? u.ok / u.calls : 0;
                        return <span className={rate < 0.95 ? "text-hot font-medium" : ""} title={`失败 ${u.failed} · 结果未知 ${u.unknown}`}>{`${Math.round(rate * 1000) / 10}%`}</span>;
                      },
                    },
                    {
                      key: "l",
                      label: "耗时 (p50 / p95)",
                      align: "right",
                      className: "w-28",
                      render: (u) => <span className="whitespace-nowrap text-[12px]">{`${secs(u.p50)} / ${secs(u.p95)}`}</span>,
                    },
                    {
                      key: "t",
                      label: "输入 / 输出 Token",
                      align: "right",
                      className: "w-36",
                      render: (u) => <span className="whitespace-nowrap text-[12px]">{`${num(u.tokensIn)} / ${num(u.tokensOut)}`}</span>,
                    },
                    {
                      key: "$",
                      label: "费用",
                      align: "right",
                      className: "w-24",
                      render: (u) =>
                        u.actualCost !== null ? (
                          `${money(u.actualCost)}${u.currency && u.currency !== "CNY" ? ` ${u.currency}` : ""}`
                        ) : u.estimate ? (
                          <span title="按用量 × 单价推算">≈ {money(u.estimate.amount)}{u.estimate.currency !== "CNY" ? ` ${u.estimate.currency}` : ""}</span>
                        ) : (
                          <span className="whitespace-nowrap text-ink-4" title="服务商没有返回费用，按 token 数和你的模型单价自己估算">未定价</span>
                        ),
                    },
                  ]}
                />
              ) : (
                <Empty>{m.days} 天内没有调用{total === 0 && c.vision ? "（只在有图片时使用）" : ""}</Empty>
              )}
            </Card>
          );
        })}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title="切换记录" pad={false}>
          {m.history.length ? (
            <DataTable
              dense
              minWidth="0"
              rows={m.history}
              rowKey={(h) => `${h.at}|${h.subject}`}
              columns={[
                { key: "at", label: "时间", className: "w-32", render: (h) => <span className="num whitespace-nowrap text-[12px]">{bj(h.at)}</span> },
                { key: "c", label: "能力", className: "w-24", render: (h) => <span className="whitespace-nowrap font-medium text-[12.5px]">{labelOf(h.subject)}</span> },
                {
                  key: "m",
                  label: "模型变更",
                  render: (h) => (
                    <div className="font-mono text-[11.5px] break-all leading-tight">
                      <span className="text-ink-3">{h.before?.model ?? "—"}</span>
                      <span className="mx-1 text-ink-4">→</span>
                      <span className="text-ink font-medium">{h.after?.model ?? "—"}</span>
                    </div>
                  ),
                },
                { key: "r", label: "原因", render: (h) => <span className="text-ink-3 text-[12px] break-words">{h.reason || "—"}</span> },
                { key: "a", label: "操作人", className: "w-20", render: (h) => <span className="whitespace-nowrap text-ink-3 text-[12px]">{h.actor}</span> },
              ]}
            />
          ) : (
            <Empty>还没有在后台切换过模型</Empty>
          )}
        </Card>
        <Card title="近期评测（SelectBench）" right={<Link to="/admin/models/evaluation" className="text-accent">全部评测</Link>} pad={false}>
          {m.benches.length ? (
            <DataTable
              dense
              minWidth="0"
              rows={m.benches}
              rowKey={(b) => b.id}
              columns={[
                { key: "l", label: "运行", render: (b) => <Link to={`/admin/models/evaluation/${b.id}`} className="font-medium text-ink hover:text-accent">{b.label}</Link> },
                { key: "m", label: "模型", render: (b) => <span className="font-mono text-[11.5px] text-ink-3 break-all">{b.models.join("、")}</span> },
                { key: "n", label: "样本", align: "right", className: "w-16", render: (b) => num(b.sample_size) },
                { key: "at", label: "时间", className: "w-32", render: (b) => <span className="num whitespace-nowrap text-[12px]">{bj(b.created_at)}</span> },
              ]}
            />
          ) : (
            <Empty>还没有导入对比运行</Empty>
          )}
        </Card>
      </div>

      <ReasonDialog
        open={!!target}
        title={`切换模型：${target?.label ?? ""}`}
        description="只影响之后的新任务。选“恢复默认”会回到该分析能力的预设模型。"
        confirmLabel="切换"
        busy={pending === "switch"}
        onClose={() => setTarget(null)}
        onSubmit={async (reason) =>
          (await run("POST", `/api/admin/models/${target!.key}`, { model: choice === "__default" ? null : choice, reason }, { label: "switch", success: "已切换，下一次调用生效" })) !== null
        }
      >
        <Field label="模型">
          <Select value={choice} onChange={(e) => setChoice(e.target.value)}>
            {m.choices
              .filter((x) => !target?.vision || x.vision)
              .map((x) => (
                <option key={x.key} value={x.key} disabled={!x.configured && x.key !== target?.current.model}>
                  {x.key}（{x.provider} · {x.service}{x.configured ? "" : " · 未配置"}）
                </option>
              ))}
            <option value="__default">恢复默认（{target?.defaultModel}）</option>
          </Select>
        </Field>
      </ReasonDialog>
    </AdminPage>
  );
}
