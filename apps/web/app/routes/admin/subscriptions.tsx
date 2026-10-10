import { SITE } from "@evsir/industry/site";
import { useState } from "react";
import type { Route } from "./+types/subscriptions";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Field, Input, ReasonDialog, Select } from "../../features/admin/ui";

type PlanKey = "free" | "premium";
interface Plan {
  plan: PlanKey;
  displayName: string;
  description: string;
  benefits: string[];
  watchlistLimit: number | null;
  analystEnabled: boolean;
  updatedAt: string;
}
interface PlansData { free: Plan; premium: Plan }
interface Price {
  id: number;
  plan: string;
  billingInterval: "month" | "year";
  providerPriceId: string;
  amountMinor: number;
  currency: string;
  active: boolean;
  updatedAt: string;
}
interface PaymentData {
  config: { enabled: boolean; environment: "sandbox" | "production"; apiKeyMasked: string | null; clientTokenMasked: string | null; apiKeyConfigured: boolean; clientTokenConfigured: boolean; webhookSecretConfigured: boolean; updatedAt: string | null };
  prices: Price[];
}

export async function loader({ request }: Route.LoaderArgs) {
  const [plans, payment] = await Promise.all([
    adminGet<PlansData>(request, "/api/admin/membership/plans"),
    adminGet<PaymentData>(request, "/api/admin/membership/config"),
  ]);
  return { plans, payment };
}

export const meta: Route.MetaFunction = () => [{ title: `订阅管理 · ${SITE.name} 后台` }];

function PlanEditor({ plan }: { plan: Plan }) {
  const { run, pending } = useAdminAction();
  const [name, setName] = useState(plan.displayName);
  const [description, setDescription] = useState(plan.description);
  const [benefits, setBenefits] = useState(plan.benefits.join("\n"));
  const [unlimitedWatchlists, setUnlimitedWatchlists] = useState(plan.watchlistLimit === null);
  const [watchlistLimit, setWatchlistLimit] = useState(plan.watchlistLimit === null ? "" : String(plan.watchlistLimit));
  const [analystEnabled, setAnalystEnabled] = useState(plan.analystEnabled);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const pendingLabel = `membership-plan-${plan.plan}`;

  async function save(reason: string) {
    const limit = unlimitedWatchlists ? null : Number(watchlistLimit);
    if (limit !== null && (!Number.isSafeInteger(limit) || limit < 0 || limit > 100_000 || watchlistLimit.trim() === "")) {
      setValidationError("请填写 0 至 100000 之间的观察清单上限，或选择不限数量。");
      return false;
    }
    const items = benefits.split("\n").map((benefit) => benefit.trim()).filter(Boolean);
    if (items.length > 8 || items.some((benefit) => benefit.length > 120)) {
      setValidationError("权益文案最多 8 条，每条不超过 120 个字符。");
      return false;
    }
    setValidationError(null);
    return (await run("PUT", `/api/admin/membership/plans/${plan.plan}`, {
      displayName: name,
      description,
      benefits: items,
      watchlistLimit: limit,
      analystEnabled,
      reason,
    }, { label: pendingLabel, success: `${plan.displayName}方案已保存` })) !== null;
  }

  return (
    <Card title={`${plan.displayName}方案`} right={<div className="flex items-center gap-2"><Badge>{plan.plan === "free" ? "固定 ¥0 / 永久" : "高级方案"}</Badge><span className="text-[11px]">更新于 {bj(plan.updatedAt, true)}</span></div>}>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="方案名称"><Input maxLength={40} value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="方案说明"><Input maxLength={240} value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
        <Field label="公开权益文案（每行一条，最多 8 条）">
          <textarea rows={5} maxLength={1000} value={benefits} onChange={(event) => setBenefits(event.target.value)} className="w-full rounded-control border border-line bg-bg px-3 py-2.5 text-[13px] leading-6 text-ink outline-none focus:border-accent" />
        </Field>
        <div className="space-y-3">
          <Field label="观察清单上限">
            <div className="flex items-center gap-3">
              <Input type="number" min={0} max={100000} step={1} disabled={unlimitedWatchlists} value={watchlistLimit} onChange={(event) => setWatchlistLimit(event.target.value)} />
              <label className="flex shrink-0 items-center gap-2 text-[12px] text-ink-3"><input type="checkbox" checked={unlimitedWatchlists} onChange={(event) => setUnlimitedWatchlists(event.target.checked)} />不限数量</label>
            </div>
          </Field>
          <label className="flex items-start gap-2 rounded-control border border-line px-3 py-3 text-[12.5px] text-ink-2">
            <input className="mt-0.5" type="checkbox" checked={analystEnabled} onChange={(event) => setAnalystEnabled(event.target.checked)} />
            <span><span className="block font-medium">启用 AI 分析师与历史分析</span><span className="mt-0.5 block text-[11.5px] text-ink-4">同时控制分析提交和分析历史接口。</span></span>
          </label>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-[11.5px] text-ink-4">方案权限由服务端执行；金额从对应 Paddle 价格读取。</span>
        <Button tone="primary" onClick={() => { setValidationError(null); setDialogOpen(true); }}>保存方案</Button>
      </div>
      <ReasonDialog open={dialogOpen} title={`保存${plan.displayName}方案`} description="方案文案和权限会立即用于定价页面及会员接口，请说明本次调整原因。" confirmLabel="保存方案" busy={pending === pendingLabel} onClose={() => setDialogOpen(false)} onSubmit={save}>
        {validationError && <p role="alert" className="text-[12px] text-hot">{validationError}</p>}
        <p className="text-[12px] text-ink-3">保存后方案文案与权限即时生效，后台会记录操作原因。</p>
      </ReasonDialog>
    </Card>
  );
}

function PaymentView({ data }: { data: PaymentData }) {
  const { run, pending } = useAdminAction();
  const [configOpen, setConfigOpen] = useState(false);
  const [priceOpen, setPriceOpen] = useState(false);
  const [editingPrice, setEditingPrice] = useState<Price | null>(null);
  const [enabled, setEnabled] = useState(data.config.enabled);
  const [apiKey, setApiKey] = useState("");
  const [clientToken, setClientToken] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [clearApiKey, setClearApiKey] = useState(false);
  const [clearClientToken, setClearClientToken] = useState(false);
  const [clearWebhookSecret, setClearWebhookSecret] = useState(false);
  const [priceForm, setPriceForm] = useState({ billingInterval: "month" as "month" | "year", providerPriceId: "", amountMinor: "", currency: "CNY" });

  function openCreatePrice() {
    setEditingPrice(null);
    setPriceForm({ billingInterval: "month", providerPriceId: "", amountMinor: "", currency: "CNY" });
    setPriceOpen(true);
  }
  function openEditPrice(price: Price) {
    setEditingPrice(price);
    setPriceForm({ billingInterval: price.billingInterval, providerPriceId: price.providerPriceId, amountMinor: String(price.amountMinor), currency: price.currency });
    setPriceOpen(true);
  }

  return (
    <div className="space-y-5">
      <Card title="Paddle 支付配置" right={<Badge tone={data.config.enabled ? "ok" : "muted"}>{data.config.enabled ? "已启用" : "未启用"}</Badge>}>
        <p className="text-[12.5px] leading-relaxed text-ink-3">API Key、Client-side Token 与 webhook secret 均使用 AES-256-GCM 加密保存，读取时只显示掩码；留空表示保留已有值。启用前需配置三项凭据和至少一个有效价格。</p>
        <div className="mt-3 flex flex-wrap gap-2 text-[12px] text-ink-4"><span>环境：{data.config.environment === "production" ? "正式" : "Sandbox"}</span><span>API Key：{data.config.apiKeyMasked ?? "未配置"}</span><span>Client Token：{data.config.clientTokenMasked ?? "未配置"}</span><span>Webhook：{data.config.webhookSecretConfigured ? "已配置" : "未配置"}</span>{data.config.updatedAt && <span>更新于 {bj(data.config.updatedAt, true)}</span>}</div>
        <Button className="mt-4" onClick={() => { setEnabled(data.config.enabled); setApiKey(""); setClientToken(""); setWebhookSecret(""); setClearApiKey(false); setClearClientToken(false); setClearWebhookSecret(false); setConfigOpen(true); }}>配置支付</Button>
      </Card>

      <Card title="高级会员价格" right={<Button size="sm" tone="primary" onClick={openCreatePrice}>添加价格</Button>} pad={false}>
        <DataTable
          rows={data.prices}
          rowKey={(price) => price.id}
          empty="还没有价格记录。请先在 Paddle 创建月付或年付价格，再添加对应的 Paddle Price ID 和金额。"
          columns={[
            { key: "interval", label: "周期", render: (price) => price.billingInterval === "year" ? "年付" : "月付" },
            { key: "amount", label: "前台显示金额", render: (price) => `${new Intl.NumberFormat("zh-CN", { style: "currency", currency: price.currency }).format(price.amountMinor / 100)} / ${price.billingInterval === "year" ? "年" : "月"}` },
            { key: "external", label: "Paddle Price ID", render: (price) => <span className="font-mono text-[11px] text-ink-3">{price.providerPriceId}</span> },
            { key: "active", label: "状态", render: (price) => <Badge tone={price.active ? "ok" : "muted"}>{price.active ? "启用" : "停用"}</Badge> },
            { key: "actions", label: "操作", render: (price) => <div className="flex gap-1"><Button size="sm" onClick={() => openEditPrice(price)}>编辑</Button><Button size="sm" tone={price.active ? "danger" : "secondary"} busy={pending === `price-toggle-${price.id}`} onClick={() => run("PATCH", `/api/admin/membership/prices/${price.id}`, { active: !price.active, reason: price.active ? "后台停用高级会员价格" : "后台启用高级会员价格" }, { label: `price-toggle-${price.id}`, success: price.active ? "价格已停用" : "价格已启用" })}>{price.active ? "停用" : "启用"}</Button></div> },
          ]}
        />
        <p className="px-3 pb-3 text-[11.5px] leading-relaxed text-ink-4">前台展示此处启用的金额，结账则按 Paddle Price ID 收费。录入金额必须与该 Paddle 价格的实际售价一致；本页不修改 Paddle 中的产品或价格。</p>
      </Card>

      <ReasonDialog open={configOpen} title="更新 Paddle 支付配置" description="切换环境请同时替换 API Key、Client-side Token 和 webhook secret。密钥不会写入审计日志。" confirmLabel="保存配置" busy={pending === "membership-config"} onClose={() => setConfigOpen(false)} onSubmit={async (reason) => (await run("PUT", "/api/admin/membership/config", { enabled, ...(apiKey.trim() ? { paddleApiKey: apiKey.trim() } : {}), ...(clientToken.trim() ? { paddleClientToken: clientToken.trim() } : {}), ...(webhookSecret.trim() ? { webhookSecret: webhookSecret.trim() } : {}), clearApiKey, clearClientToken, clearWebhookSecret, reason }, { label: "membership-config", success: "会员支付配置已保存" })) !== null}>
        <Field label="启用会员购买"><Select value={enabled ? "true" : "false"} onChange={(event) => setEnabled(event.target.value === "true")}><option value="false">停用</option><option value="true">启用</option></Select></Field>
        <Field label={`Paddle API Key${data.config.apiKeyMasked ? `（${data.config.apiKeyMasked}）` : ""}`}><Input type="password" autoComplete="new-password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="留空保留现有密钥" /></Field>
        <Field label={`Paddle Client-side Token${data.config.clientTokenMasked ? `（${data.config.clientTokenMasked}）` : ""}`}><Input type="password" autoComplete="new-password" value={clientToken} onChange={(event) => setClientToken(event.target.value)} placeholder="留空保留已有令牌" /></Field>
        <Field label="Webhook Secret"><Input type="password" autoComplete="new-password" value={webhookSecret} onChange={(event) => setWebhookSecret(event.target.value)} placeholder={data.config.webhookSecretConfigured ? "留空保留现有密钥" : "粘贴 Paddle webhook secret"} /></Field>
        <div className="flex flex-wrap gap-4 text-[12px] text-ink-3"><label className="flex items-center gap-2"><input type="checkbox" checked={clearApiKey} onChange={(event) => setClearApiKey(event.target.checked)} />清除 API Key</label><label className="flex items-center gap-2"><input type="checkbox" checked={clearClientToken} onChange={(event) => setClearClientToken(event.target.checked)} />清除 Client Token</label><label className="flex items-center gap-2"><input type="checkbox" checked={clearWebhookSecret} onChange={(event) => setClearWebhookSecret(event.target.checked)} />清除 Webhook Secret</label></div>
      </ReasonDialog>

      <ReasonDialog open={priceOpen} title={editingPrice ? "编辑高级会员价格" : "添加高级会员价格"} description="请填写 Paddle 控制台中已有的 Price ID 和相同金额；此操作只保存本地价格映射，不会发起收费或修改 Paddle 价格。" confirmLabel={editingPrice ? "保存价格" : "添加价格"} busy={pending === "membership-price"} onClose={() => setPriceOpen(false)} onSubmit={async (reason) => {
        const body = { ...priceForm, amountMinor: Number(priceForm.amountMinor), reason };
        const method = editingPrice ? "PATCH" : "POST";
        const path = editingPrice ? `/api/admin/membership/prices/${editingPrice.id}` : "/api/admin/membership/prices";
        return (await run(method, path, body, { label: "membership-price", success: editingPrice ? "会员价格已更新" : "会员价格已添加" })) !== null;
      }}>
        <Field label="计费周期"><Select value={priceForm.billingInterval} onChange={(event) => setPriceForm({ ...priceForm, billingInterval: event.target.value as "month" | "year" })}><option value="month">每月</option><option value="year">每年</option></Select></Field>
        <Field label="Paddle Price ID"><Input value={priceForm.providerPriceId} onChange={(event) => setPriceForm({ ...priceForm, providerPriceId: event.target.value })} placeholder="pri_…" /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="金额（最小货币单位）"><Input type="number" min="1" step="1" value={priceForm.amountMinor} onChange={(event) => setPriceForm({ ...priceForm, amountMinor: event.target.value })} /></Field><Field label="币种"><Select value={priceForm.currency} onChange={(event) => setPriceForm({ ...priceForm, currency: event.target.value.toUpperCase() })}><option value="CNY">CNY</option><option value="USD">USD</option><option value="EUR">EUR</option></Select></Field></div>
      </ReasonDialog>
    </div>
  );
}

export default function SubscriptionsAdmin({ loaderData }: Route.ComponentProps) {
  return (
    <AdminPage title="订阅管理" subtitle="管理会员方案在前台展示的文案、可用权益、订阅金额与 Paddle 支付配置。">
      <div className="space-y-5">
        <div className="grid gap-4 xl:grid-cols-2">
          <PlanEditor key={`${loaderData.plans.free.plan}:${loaderData.plans.free.updatedAt}`} plan={loaderData.plans.free} />
          <PlanEditor key={`${loaderData.plans.premium.plan}:${loaderData.plans.premium.updatedAt}`} plan={loaderData.plans.premium} />
        </div>
        <PaymentView data={loaderData.payment} />
      </div>
    </AdminPage>
  );
}
