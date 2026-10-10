import { SITE } from "@evsir/industry/site";
import { useRef, useState } from "react";
import type { Route } from "./+types/settings";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, num } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Input, ReasonDialog } from "../../features/admin/ui";
import { toast } from "../../features/admin/toast";

interface Settings {
  contact: { wechatQr: string; feishuQr: string };
  targets: Array<{ key: string; purpose: string; kind: string; enabled: boolean; enabled_at: string | null; config_ref: string | null; note: string | null; deliveries_7d: number; last_sent_at: string | null }>;
  budgets: Array<{ service: string; per_minute: number; per_hour: number; per_day: number; note: string | null; updated_at: string; used_day: number; used_hour: number }>;
  selectionPolicy: { autoPublishScore: number; autoFeatureScore: number; reviewFloor: number };
}

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<Settings>(request, "/api/admin/settings");
}

export const meta: Route.MetaFunction = () => [{ title: `设置 · ${SITE.name} 后台` }];

function QrSlot({ slot, label, src }: { slot: "wechatQr" | "feishuQr"; label: string; src: string }) {
  const { run, pending } = useAdminAction();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-4">
      <img src={src} alt={label} className="size-28 rounded-card bg-white object-contain p-1.5 ring-1 ring-line" />
      <div>
        <div className="text-[14px] font-medium text-ink">{label}</div>
        <div className="mt-0.5 break-all font-mono text-[11.5px] text-ink-4">{src}</div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (file.size > 2 * 1024 * 1024) return toast("图片最大 2MB", "error");
            const image = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
            await run("POST", "/api/admin/settings/contact-qr", { slot, image }, { label: `qr-${slot}`, success: `${label}已更换，关于页 5 分钟内更新` });
          }}
        />
        <Button className="mt-2" size="sm" busy={pending === `qr-${slot}`} onClick={() => input.current?.click()}>更换图片</Button>
      </div>
    </div>
  );
}

function BudgetRow({ b }: { b: Settings["budgets"][number] }) {
  const { run, pending } = useAdminAction();
  const [v, setV] = useState({ perMinute: b.per_minute, perHour: b.per_hour, perDay: b.per_day });
  const [open, setOpen] = useState(false);
  const changed = v.perMinute !== b.per_minute || v.perHour !== b.per_hour || v.perDay !== b.per_day;
  return (
    <tr className="border-b border-line/70 last:border-0">
      <td className="px-3 py-2 font-mono text-[12.5px]">{b.service}</td>
      {(["perMinute", "perHour", "perDay"] as const).map((k) => (
        <td key={k} className="px-3 py-2">
          <Input type="number" min={0} className="!w-24 !py-1 text-right" value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} />
        </td>
      ))}
      <td className="num px-3 py-2 text-right text-ink-3">{num(b.used_hour)} / {num(b.used_day)}</td>
      <td className="px-3 py-2 text-right">
        <Button size="sm" tone="primary" disabled={!changed} onClick={() => setOpen(true)}>保存</Button>
        <ReasonDialog
          open={open}
          title={`调整 ${b.service} 的请求上限`}
          description="上限是付费请求的熔断：超过后请求暂停并按窗口重试。填 0 表示立即停用这个服务。"
          confirmLabel="保存"
          busy={pending === "budget"}
          onClose={() => setOpen(false)}
          onSubmit={async (reason) => (await run("PUT", `/api/admin/budgets/${encodeURIComponent(b.service)}`, { ...v, reason }, { label: "budget", success: "上限已更新" })) !== null}
        />
      </td>
    </tr>
  );
}

function SelectionPolicyCard({ policy }: { policy: Settings["selectionPolicy"] }) {
  const { run, pending } = useAdminAction();
  const [value, setValue] = useState({ autoPublishScore: policy.autoPublishScore, autoFeatureScore: policy.autoFeatureScore });
  const [open, setOpen] = useState(false);
  const changed = value.autoPublishScore !== policy.autoPublishScore || value.autoFeatureScore !== policy.autoFeatureScore;
  return (
    <Card title="自动发布与精选阈值">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-[12px] text-ink-3">自动发布总分<input type="number" min={0} max={100} value={value.autoPublishScore} onChange={(e) => setValue({ ...value, autoPublishScore: Number(e.target.value) })} className="mt-1.5 w-full rounded-control border border-line bg-bg px-3 py-2 text-[13px] text-ink" /></label>
        <label className="text-[12px] text-ink-3">自动精选总分<input type="number" min={0} max={100} value={value.autoFeatureScore} onChange={(e) => setValue({ ...value, autoFeatureScore: Number(e.target.value) })} className="mt-1.5 w-full rounded-control border border-line bg-bg px-3 py-2 text-[13px] text-ink" /></label>
      </div>
      <p className="mt-3 text-[12px] leading-5 text-ink-3">总分按重要性 40%、新颖度 20%、趋势 20%、时效性 20% 计算；40 分以下为草稿，40 分至自动发布阈值之间待人工审核，达到自动发布阈值后发布，达到自动精选阈值后进入精选。</p>
      <Button className="mt-4" disabled={!changed} onClick={() => setOpen(true)}>保存阈值</Button>
      <ReasonDialog open={open} title="调整 AI 判选阈值" description="新阈值只作用于之后的处理；历史分析需要从内容诊断中明确重新处理。" confirmLabel="保存" busy={pending === "selection-policy"} onClose={() => setOpen(false)} onSubmit={async (reason) => (await run("PUT", "/api/admin/selection-policy", { ...value, reason }, { label: "selection-policy", success: "判选阈值已更新" })) !== null} />
    </Card>
  );
}

function TargetToggle({ t }: { t: Settings["targets"][number] }) {
  const { run, pending } = useAdminAction();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" tone={t.enabled ? "danger" : "primary"} onClick={() => setOpen(true)}>{t.enabled ? "停用" : "启用"}</Button>
      <ReasonDialog
        open={open}
        title={`${t.enabled ? "停用" : "启用"}：${t.note ?? t.key}`}
        description={t.enabled ? "停用后新的推送不再发往这个群。" : "启用时间会被记录：启用之前的内容不会补推。开发与彩排环境即使启用也不会真的发出。"}
        danger={t.enabled}
        confirmLabel={t.enabled ? "停用" : "启用"}
        busy={pending === "target"}
        onClose={() => setOpen(false)}
        onSubmit={async (reason) => (await run("POST", `/api/admin/notify-targets/${encodeURIComponent(t.key)}`, { enabled: !t.enabled, reason }, { label: "target", success: "已更新" })) !== null}
      />
    </>
  );
}

export default function SettingsAdmin({ loaderData: s }: Route.ComponentProps) {
  return (
    <AdminPage title="设置" subtitle="不改代码即可替换的运营设置。每次修改都写入审计记录。">
      <SelectionPolicyCard key={`${s.selectionPolicy.autoPublishScore}-${s.selectionPolicy.autoFeatureScore}`} policy={s.selectionPolicy} />
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="关于页二维码">
          <div className="space-y-5">
            <QrSlot slot="wechatQr" label="微信公众号二维码" src={s.contact.wechatQr} />
            <QrSlot slot="feishuQr" label="飞书群二维码" src={s.contact.feishuQr} />
          </div>
        </Card>
        <Card title="通知目的地" pad={false}>
          <DataTable
            rows={s.targets}
            rowKey={(t) => t.key}
            columns={[
              {
                key: "k",
                label: "目的地",
                render: (t) => (
                  <div className="min-w-0 pr-2">
                    <div className="font-medium text-ink">{t.note ?? t.key}</div>
                    <div className="font-mono text-[11.5px] text-ink-4 break-all">{t.key} · {t.config_ref}</div>
                  </div>
                ),
              },
              {
                key: "e",
                label: "状态",
                className: "w-32",
                render: (t) => (t.enabled ? <Badge tone="ok">启用于 {bj(t.enabled_at)}</Badge> : <Badge>停用</Badge>),
              },
              { key: "d", label: "7 天投递", align: "right", className: "w-24", render: (t) => num(t.deliveries_7d) },
              { key: "a", label: "", align: "right", className: "w-20", render: (t) => <TargetToggle t={t} /> },
            ]}
          />
        </Card>
      </div>
      <Card className="mt-5" title="付费请求上限" right={<span>已用：近 1 小时 / 近 24 小时</span>} pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-ink-3">
                <th className="px-3 py-2 font-medium">服务</th>
                <th className="w-28 px-3 py-2 font-medium">每分钟</th>
                <th className="w-28 px-3 py-2 font-medium">每小时</th>
                <th className="w-28 px-3 py-2 font-medium">每天</th>
                <th className="w-36 px-3 py-2 text-right font-medium">已用</th>
                <th className="w-20" />
              </tr>
            </thead>
            <tbody>{s.budgets.map((b) => <BudgetRow key={`${b.service}-${b.updated_at}`} b={b} />)}</tbody>
          </table>
        </div>
      </Card>
    </AdminPage>
  );
}
