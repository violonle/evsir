import { SITE } from "@evsir/industry/site";
import { useState } from "react";
import type { Route } from "./+types/model-catalog";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { money, num } from "../../features/admin/format";
import { toast } from "../../features/admin/toast";
import { AdminPage, Badge, Button, Card, DataTable, Empty, Field, Input, ReasonDialog, Select, Stat, Textarea } from "../../features/admin/ui";
import { ModelWorkspaceNav } from "../../features/admin/ModelWorkspaceNav";

interface CatalogModel {
  id: string;
  name: string;
  modelId: string;
  contextWindow: number;
  inputPerMtok: number | null;
  outputPerMtok: number | null;
  currency: "CNY" | "USD";
  maxTokenBonus: number;
  vision: boolean;
  jsonMode: boolean;
  extra: Record<string, unknown>;
  isActive: boolean;
  capabilitiesUsing: string[];
}
interface Provider {
  id: string;
  name: string;
  service: string;
  apiBaseUrl: string;
  apiKeyMasked: string | null;
  isActive: boolean;
  createdAt: string;
  models: CatalogModel[];
  capabilitiesUsing: string[];
}
interface Data { providers: Provider[] }
interface ProviderDraft { id: string; service: string; name: string; apiBaseUrl: string; apiKey: string; clearApiKey: boolean }
interface ModelDraft {
  id: string; providerId: string; name: string; modelId: string; contextWindow: string;
  inputPerMtok: string; outputPerMtok: string; currency: "CNY" | "USD"; maxTokenBonus: string;
  vision: boolean; jsonMode: boolean; extra: string;
}

const emptyProvider = (): ProviderDraft => ({ id: "", service: "", name: "", apiBaseUrl: "", apiKey: "", clearApiKey: false });
const emptyModel = (providerId = ""): ModelDraft => ({ id: "", providerId, name: "", modelId: "", contextWindow: "128000", inputPerMtok: "", outputPerMtok: "", currency: "CNY", maxTokenBonus: "0", vision: false, jsonMode: true, extra: "{}" });

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<Data>(request, "/api/admin/model-catalog");
}

export const meta: Route.MetaFunction = () => [{ title: `供应商与模型 · ${SITE.name} 后台` }];

export default function ModelCatalogAdmin({ loaderData: d }: Route.ComponentProps) {
  const { run, pending } = useAdminAction();
  const [providerDialog, setProviderDialog] = useState(false);
  const [providerEditing, setProviderEditing] = useState<Provider | null>(null);
  const [providerDraft, setProviderDraft] = useState<ProviderDraft>(emptyProvider());
  const [modelDialog, setModelDialog] = useState(false);
  const [modelEditing, setModelEditing] = useState<CatalogModel | null>(null);
  const [modelProviderId, setModelProviderId] = useState("");
  const [modelDraft, setModelDraft] = useState<ModelDraft>(emptyModel());
  const [providerToDelete, setProviderToDelete] = useState<Provider | null>(null);
  const [modelToDelete, setModelToDelete] = useState<CatalogModel | null>(null);
  const totalModels = d.providers.reduce((count, provider) => count + provider.models.length, 0);
  const readyProviders = d.providers.filter((provider) => provider.apiBaseUrl && provider.apiKeyMasked).length;

  const openCreateProvider = () => {
    setProviderEditing(null);
    setProviderDraft(emptyProvider());
    setProviderDialog(true);
  };
  const openEditProvider = (provider: Provider) => {
    setProviderEditing(provider);
    setProviderDraft({ id: provider.id, service: provider.service, name: provider.name, apiBaseUrl: provider.apiBaseUrl, apiKey: "", clearApiKey: false });
    setProviderDialog(true);
  };
  const openCreateModel = (providerId: string) => {
    setModelEditing(null);
    setModelProviderId(providerId);
    setModelDraft(emptyModel(providerId));
    setModelDialog(true);
  };
  const openEditModel = (providerId: string, model: CatalogModel) => {
    setModelEditing(model);
    setModelProviderId(providerId);
    setModelDraft({
      id: model.id, providerId, name: model.name, modelId: model.modelId,
      contextWindow: String(model.contextWindow),
      inputPerMtok: model.inputPerMtok === null ? "" : String(model.inputPerMtok),
      outputPerMtok: model.outputPerMtok === null ? "" : String(model.outputPerMtok),
      currency: model.currency, maxTokenBonus: String(model.maxTokenBonus),
      vision: model.vision, jsonMode: model.jsonMode, extra: JSON.stringify(model.extra, null, 2),
    });
    setModelDialog(true);
  };

  return (
    <AdminPage
      title="供应商与模型"
      subtitle="管理 OpenAI Compatible Chat Completions 供应商、API 密钥与模型目录。密钥在服务端加密保存，只显示掩码；模型选择仍按每项分析能力单独设置。"
      actions={<Button tone="primary" onClick={openCreateProvider}>添加供应商</Button>}
    >
      <ModelWorkspaceNav />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="供应商" value={num(d.providers.length)} />
        <Stat label="模型目录" value={num(totalModels)} />
        <Stat label="已配置密钥的供应商" value={num(readyProviders)} tone={readyProviders < d.providers.length ? "warn" : "ok"} />
      </div>

      {d.providers.length ? <div className="space-y-4">
        {d.providers.map((provider) => (
          <Card key={provider.id} pad={false} title={<span className="flex flex-wrap items-center gap-2">{provider.name}<Badge>{provider.service}</Badge><Badge tone={provider.isActive ? "ok" : "muted"}>{provider.isActive ? "启用" : "停用"}</Badge></span>}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 text-[12px] text-ink-3">
              <div className="min-w-0"><span className="mr-2 break-all font-mono">{provider.apiBaseUrl || "未配置接口地址"}</span><span>API Key：{provider.apiKeyMasked ?? "未配置"}</span></div>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" onClick={() => openCreateModel(provider.id)}>添加模型</Button>
                  <Button size="sm" onClick={() => openEditProvider(provider)}>编辑供应商</Button>
                <Button size="sm" tone={provider.isActive ? "danger" : "secondary"} disabled={provider.capabilitiesUsing.length > 0} title={provider.capabilitiesUsing.length ? `被分析能力使用：${provider.capabilitiesUsing.join("、")}` : undefined} busy={pending === `provider-toggle-${provider.id}`} onClick={() => run("PATCH", `/api/admin/model-catalog/providers/${encodeURIComponent(provider.id)}`, { isActive: !provider.isActive, reason: provider.isActive ? "后台停用供应商" : "后台启用供应商" }, { label: `provider-toggle-${provider.id}`, success: provider.isActive ? "供应商已停用" : "供应商已启用" })}>{provider.isActive ? "停用" : "启用"}</Button>
                {!provider.models.length && <Button size="sm" tone="danger" onClick={() => setProviderToDelete(provider)}>删除</Button>}
              </div>
            </div>
            <DataTable
              dense
              rows={provider.models}
              rowKey={(model) => model.id}
              empty="该供应商还没有模型。"
              columns={[
                { key: "name", label: "模型", render: (model) => <div><span className="font-medium text-ink">{model.name}</span><span className="ml-2 font-mono text-[11px] text-ink-4">{model.id}</span></div> },
                { key: "id", label: "供应商模型 ID", render: (model) => <span className="font-mono text-[12px]">{model.modelId || "未配置"}</span> },
                { key: "context", label: "上下文", align: "right", render: (model) => num(model.contextWindow) },
                { key: "input", label: "输入/百万 token", align: "right", render: (model) => model.inputPerMtok === null ? "—" : `${money(model.inputPerMtok)} ${model.currency}` },
                { key: "output", label: "输出/百万 token", align: "right", render: (model) => model.outputPerMtok === null ? "—" : `${money(model.outputPerMtok)} ${model.currency}` },
                { key: "flags", label: "能力 / 状态", render: (model) => <div className="flex flex-wrap gap-1">{model.vision && <Badge tone="info">视觉</Badge>}{model.jsonMode && <Badge>JSON</Badge>}<Badge tone={model.isActive ? "ok" : "muted"}>{model.isActive ? "启用" : "停用"}</Badge>{model.capabilitiesUsing.length > 0 && <Badge tone="warn">{model.capabilitiesUsing.length} 项能力使用中</Badge>}</div> },
                { key: "actions", label: "", align: "right", render: (model) => <div className="flex justify-end gap-1"><Button size="sm" onClick={() => openEditModel(provider.id, model)}>编辑</Button><Button size="sm" tone={model.isActive ? "danger" : "secondary"} disabled={model.capabilitiesUsing.length > 0} title={model.capabilitiesUsing.length ? `被分析能力使用：${model.capabilitiesUsing.join("、")}` : undefined} busy={pending === `model-toggle-${model.id}`} onClick={() => run("PATCH", `/api/admin/model-catalog/models/${encodeURIComponent(model.id)}`, { isActive: !model.isActive, reason: model.isActive ? "后台停用模型" : "后台启用模型" }, { label: `model-toggle-${model.id}`, success: model.isActive ? "模型已停用" : "模型已启用" })}>{model.isActive ? "停用" : "启用"}</Button><Button size="sm" tone="danger" disabled={model.capabilitiesUsing.length > 0} title={model.capabilitiesUsing.length ? `被分析能力使用：${model.capabilitiesUsing.join("、")}` : undefined} onClick={() => setModelToDelete(model)}>删除</Button></div> },
              ]}
            />
          </Card>
        ))}
      </div> : <Card><Empty>尚无供应商，请先添加供应商并配置 API Key。</Empty></Card>}

      <ReasonDialog
        open={providerDialog}
        title={providerEditing ? `编辑供应商：${providerEditing.name}` : "添加供应商"}
        description={providerEditing ? "服务标识保持不变；API Key 留空表示不修改。清除密钥后，此供应商的模型将无法调用。" : "仅支持 OpenAI Compatible Chat Completions 接口。服务标识用于回执与预算统计，创建后不可更改。"}
        confirmLabel={providerEditing ? "保存供应商" : "创建供应商"}
        busy={pending === (providerEditing ? "provider-update" : "provider-create")}
        onClose={() => setProviderDialog(false)}
        onSubmit={async (reason) => {
          const payload = providerEditing
            ? { name: providerDraft.name, apiBaseUrl: providerDraft.apiBaseUrl, apiKey: providerDraft.apiKey, clearApiKey: providerDraft.clearApiKey, reason }
            : { id: providerDraft.id, service: providerDraft.service, name: providerDraft.name, apiBaseUrl: providerDraft.apiBaseUrl, apiKey: providerDraft.apiKey, reason };
          return (await run(providerEditing ? "PATCH" : "POST", providerEditing ? `/api/admin/model-catalog/providers/${encodeURIComponent(providerEditing.id)}` : "/api/admin/model-catalog/providers", payload, { label: providerEditing ? "provider-update" : "provider-create", success: providerEditing ? "供应商已更新" : "供应商已添加" })) !== null;
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="供应商 ID" hint="小写英文、数字、点、短横线；创建后固定"><Input value={providerDraft.id} disabled={!!providerEditing} onChange={(e) => setProviderDraft({ ...providerDraft, id: e.target.value.trim().toLowerCase() })} placeholder="例如 volcengine" /></Field>
          <Field label="服务标识" hint="用于回执和预算分组；创建后固定"><Input value={providerDraft.service} disabled={!!providerEditing} onChange={(e) => setProviderDraft({ ...providerDraft, service: e.target.value.trim().toLowerCase() })} placeholder="例如 volcengine" /></Field>
          <Field label="供应商名称"><Input value={providerDraft.name} onChange={(e) => setProviderDraft({ ...providerDraft, name: e.target.value })} placeholder="例如 火山引擎" /></Field>
          <Field label="API Base URL"><Input value={providerDraft.apiBaseUrl} onChange={(e) => setProviderDraft({ ...providerDraft, apiBaseUrl: e.target.value })} placeholder="https://api.example.com/v1" /></Field>
          <Field label={providerEditing ? "更换 API Key（留空不修改）" : "API Key"}><Input type="password" autoComplete="new-password" value={providerDraft.apiKey} onChange={(e) => setProviderDraft({ ...providerDraft, apiKey: e.target.value })} placeholder={providerEditing?.apiKeyMasked ?? "输入供应商 API Key"} /></Field>
          {providerEditing?.apiKeyMasked && <label className="flex items-center gap-2 self-end pb-2 text-[12.5px] text-hot"><input type="checkbox" checked={providerDraft.clearApiKey} onChange={(e) => setProviderDraft({ ...providerDraft, clearApiKey: e.target.checked, apiKey: "" })} />清除已保存密钥</label>}
        </div>
      </ReasonDialog>

      <ReasonDialog
        open={modelDialog}
        title={modelEditing ? `编辑模型：${modelEditing.name}` : "添加模型"}
        description="模型 ID 是分析能力切换列表使用的稳定标识；供应商模型 ID 会发送给 OpenAI 兼容接口。"
        confirmLabel={modelEditing ? "保存模型" : "添加模型"}
        busy={pending === (modelEditing ? "model-update" : "model-create")}
        onClose={() => setModelDialog(false)}
        onSubmit={async (reason) => {
          let extra: Record<string, unknown>;
          try { extra = JSON.parse(modelDraft.extra) as Record<string, unknown>; if (!extra || Array.isArray(extra) || typeof extra !== "object") throw new Error(); }
          catch { toast("额外请求参数必须是 JSON 对象", "error"); return false; }
          const values = {
            contextWindow: Number(modelDraft.contextWindow),
            inputPerMtok: modelDraft.inputPerMtok === "" ? null : Number(modelDraft.inputPerMtok),
            outputPerMtok: modelDraft.outputPerMtok === "" ? null : Number(modelDraft.outputPerMtok),
            maxTokenBonus: Number(modelDraft.maxTokenBonus),
            extra,
            reason,
          };
          const body = modelEditing
            ? { name: modelDraft.name, modelId: modelDraft.modelId, ...values }
            : { id: modelDraft.id, providerId: modelDraft.providerId, name: modelDraft.name, modelId: modelDraft.modelId, ...values };
          return (await run(modelEditing ? "PATCH" : "POST", modelEditing ? `/api/admin/model-catalog/models/${encodeURIComponent(modelEditing.id)}` : "/api/admin/model-catalog/models", body, { label: modelEditing ? "model-update" : "model-create", success: modelEditing ? "模型已更新" : "模型已添加" })) !== null;
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="目录 ID" hint="小写英文、数字、点、短横线；作为分析能力选项的稳定值"><Input value={modelDraft.id} disabled={!!modelEditing} onChange={(e) => setModelDraft({ ...modelDraft, id: e.target.value.trim().toLowerCase() })} placeholder="例如 glm-4.5-air" /></Field>
          <Field label="供应商"><Select value={modelProviderId} disabled={!!modelEditing} onChange={(e) => { setModelProviderId(e.target.value); setModelDraft({ ...modelDraft, providerId: e.target.value }); }}><option value="">选择供应商</option>{d.providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name} · {provider.service}</option>)}</Select></Field>
          <Field label="显示名称"><Input value={modelDraft.name} onChange={(e) => setModelDraft({ ...modelDraft, name: e.target.value })} /></Field>
          <Field label="供应商模型 ID"><Input value={modelDraft.modelId} onChange={(e) => setModelDraft({ ...modelDraft, modelId: e.target.value })} placeholder="供应商 API 中的模型标识" /></Field>
          <Field label="上下文窗口"><Input type="number" min={512} value={modelDraft.contextWindow} onChange={(e) => setModelDraft({ ...modelDraft, contextWindow: e.target.value })} /></Field>
          <Field label="最大输出 token 附加值"><Input type="number" min={0} max={32000} value={modelDraft.maxTokenBonus} onChange={(e) => setModelDraft({ ...modelDraft, maxTokenBonus: e.target.value })} /></Field>
          <Field label="输入成本 / 百万 token"><Input type="number" min={0} step="0.000001" value={modelDraft.inputPerMtok} onChange={(e) => setModelDraft({ ...modelDraft, inputPerMtok: e.target.value })} /></Field>
          <Field label="输出成本 / 百万 token"><Input type="number" min={0} step="0.000001" value={modelDraft.outputPerMtok} onChange={(e) => setModelDraft({ ...modelDraft, outputPerMtok: e.target.value })} /></Field>
          <Field label="计价币种"><Select value={modelDraft.currency} onChange={(e) => setModelDraft({ ...modelDraft, currency: e.target.value as "CNY" | "USD" })}><option value="CNY">CNY</option><option value="USD">USD</option></Select></Field>
          <div className="flex flex-wrap items-end gap-4 pb-2 text-[12.5px] text-ink-2"><label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--accent)]" checked={modelDraft.vision} onChange={(e) => setModelDraft({ ...modelDraft, vision: e.target.checked })} />支持视觉</label><label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--accent)]" checked={modelDraft.jsonMode} onChange={(e) => setModelDraft({ ...modelDraft, jsonMode: e.target.checked })} />支持 JSON 模式</label></div>
          <div className="sm:col-span-2"><Field label="额外请求参数（JSON 对象）"><Textarea className="font-mono !text-[12px]" rows={5} value={modelDraft.extra} onChange={(e) => setModelDraft({ ...modelDraft, extra: e.target.value })} spellCheck={false} /></Field></div>
        </div>
      </ReasonDialog>

      <ReasonDialog
        open={!!providerToDelete}
        title={`删除供应商：${providerToDelete?.name ?? ""}`}
        description="仅允许删除不含模型的供应商。删除后无法恢复。"
        confirmLabel="删除供应商"
        danger
        busy={pending === "provider-delete"}
        onClose={() => setProviderToDelete(null)}
        onSubmit={async (reason) => (await run("DELETE", `/api/admin/model-catalog/providers/${encodeURIComponent(providerToDelete!.id)}`, { reason }, { label: "provider-delete", success: "供应商已删除" })) !== null}
      />
      <ReasonDialog
        open={!!modelToDelete}
        title={`删除模型：${modelToDelete?.name ?? ""}`}
        description="被分析能力使用中的模型不能删除。删除后无法恢复。"
        confirmLabel="删除模型"
        danger
        busy={pending === "model-delete"}
        onClose={() => setModelToDelete(null)}
        onSubmit={async (reason) => (await run("DELETE", `/api/admin/model-catalog/models/${encodeURIComponent(modelToDelete!.id)}`, { reason }, { label: "model-delete", success: "模型已删除" })) !== null}
      />
    </AdminPage>
  );
}
