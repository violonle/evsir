import { SITE } from "@evsir/industry/site";
import { useState } from "react";
import { Form, useSearchParams } from "react-router";
import type { Route } from "./+types/entities";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, num } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Field, Input, Pager, ReasonDialog, Select, Stat, Textarea } from "../../features/admin/ui";

type EntityType = "company" | "product" | "technology" | "person" | "event";
interface Entity {
  id: string;
  name: string;
  type: EntityType;
  description: string | null;
  aliases: string[];
  active: boolean;
  mentionCount: number;
  relationCount: number;
  latestAt: string | null;
  createdAt: string;
  updatedAt: string;
}
interface EntitiesData { page: number; limit: number; total: number; entities: Entity[] }

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  return adminGet<EntitiesData>(request, `/api/admin/entities${url.search}`);
}

export const meta: Route.MetaFunction = () => [{ title: `实体管理 · ${SITE.name} 后台` }];

const TYPE_LABEL: Record<EntityType, string> = { company: "公司/品牌", product: "产品", technology: "技术", person: "人物", event: "事件" };
const ENTITY_TYPES = Object.entries(TYPE_LABEL) as Array<[EntityType, string]>;

export default function EntitiesAdmin({ loaderData }: Route.ComponentProps) {
  const [sp] = useSearchParams();
  const { run, pending } = useAdminAction();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Entity | null>(null);
  const [toggleEntity, setToggleEntity] = useState<Entity | null>(null);
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<EntityType>("company");
  const [description, setDescription] = useState("");
  const [aliases, setAliases] = useState("");
  const [active, setActive] = useState(true);

  function openCreate() {
    setEditing(null); setId(""); setName(""); setType("company"); setDescription(""); setAliases(""); setActive(true); setEditorOpen(true);
  }
  function openEdit(entity: Entity) {
    setEditing(entity); setId(entity.id); setName(entity.name); setType(entity.type); setDescription(entity.description ?? ""); setAliases(entity.aliases.join("，")); setActive(entity.active); setEditorOpen(true);
  }
  const aliasList = () => aliases.split(/[,，\n]/).map((alias) => alias.trim()).filter(Boolean);

  return (
      <AdminPage title="实体管理" subtitle="维护 EVSir 图谱节点的名称、类型、说明与别名。停用实体会隐藏公共图谱，历史提及和关系证据会保留。" actions={<Button tone="primary" onClick={openCreate}>新增实体</Button>}>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="全部实体" value={num(loaderData.total)} />
        <Stat label="当前页提及" value={num(loaderData.entities.reduce((sum, entity) => sum + entity.mentionCount, 0))} />
        <Stat label="当前页关系证据" value={num(loaderData.entities.reduce((sum, entity) => sum + entity.relationCount, 0))} />
      </div>
      <Card pad={false}>
        <Form method="get" className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder="搜索实体名称、ID 或别名" aria-label="搜索实体" className="max-w-md" />
          <Select name="type" defaultValue={sp.get("type") ?? ""} aria-label="实体类型" className="!w-auto"><option value="">全部类型</option>{ENTITY_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
          <Select name="active" defaultValue={sp.get("active") ?? "true"} aria-label="实体状态" className="!w-auto"><option value="true">启用</option><option value="false">已停用</option><option value="">全部状态</option></Select>
          <Button type="submit" tone="primary">筛选</Button>
          <span className="ml-auto text-[12px] text-ink-4">共 {num(loaderData.total)} 个</span>
        </Form>
        <DataTable
          rows={loaderData.entities}
          rowKey={(entity) => entity.id}
          empty="没有符合条件的图谱实体。"
          columns={[
            { key: "entity", label: "实体", render: (entity) => <div className="min-w-[200px]"><div className="font-medium text-ink">{entity.name}</div><div className="font-mono text-[10.5px] text-ink-4">{entity.id}</div>{entity.description && <div className="mt-0.5 max-w-sm text-[11px] text-ink-3">{entity.description}</div>}{entity.aliases.length > 0 && <div className="mt-0.5 text-[11px] text-ink-4">别名：{entity.aliases.join("、")}</div>}</div> },
            { key: "type", label: "类型", render: (entity) => <Badge>{TYPE_LABEL[entity.type] ?? entity.type}</Badge> },
            { key: "mentions", label: "提及", align: "right", render: (entity) => num(entity.mentionCount) },
            { key: "relations", label: "关系证据", align: "right", render: (entity) => num(entity.relationCount) },
            { key: "latest", label: "最近提及", render: (entity) => <span className="num whitespace-nowrap text-[12px]">{entity.latestAt ? bj(entity.latestAt) : "—"}</span> },
            { key: "status", label: "状态", render: (entity) => <Badge tone={entity.active ? "ok" : "muted"}>{entity.active ? "启用" : "已停用"}</Badge> },
            { key: "action", label: "操作", render: (entity) => <div className="flex gap-1"><Button size="sm" onClick={() => openEdit(entity)}>编辑</Button><Button size="sm" tone={entity.active ? "danger" : "secondary"} onClick={() => setToggleEntity(entity)}>{entity.active ? "停用" : "恢复"}</Button></div> },
          ]}
        />
      </Card>
      <Pager page={loaderData.page} hasMore={loaderData.page * loaderData.limit < loaderData.total} />

      <ReasonDialog open={editorOpen} title={editing ? `编辑实体 · ${editing.name}` : "新增图谱实体"} description="实体 ID 创建后保持不变，文章提及与图谱关系均引用这个 ID。变更名称、类型和别名会作用于后续 AI 分析。" confirmLabel={editing ? "保存实体" : "创建实体"} busy={pending === "entity-save"} onClose={() => setEditorOpen(false)} onSubmit={async (reason) => {
        const body = { name, type, description, aliases: aliasList(), ...(editing ? { active } : { id }), reason };
        const method = editing ? "PATCH" : "POST";
        const path = editing ? `/api/admin/entities/${encodeURIComponent(editing.id)}` : "/api/admin/entities";
        return (await run(method, path, body, { label: "entity-save", success: editing ? "实体已更新" : "实体已创建" })) !== null;
      }}>
        {!editing && <Field label="实体 ID"><Input required value={id} onChange={(event) => setId(event.target.value.toLowerCase())} maxLength={80} pattern="[a-z0-9][a-z0-9-]{0,79}" placeholder="例如：new-brand" /></Field>}
        <Field label="名称"><Input required value={name} onChange={(event) => setName(event.target.value)} maxLength={120} /></Field>
        <Field label="类型"><Select value={type} onChange={(event) => setType(event.target.value as EntityType)}>{ENTITY_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="实体说明（图谱节点详情展示）"><Textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} placeholder="简要说明该公司、产品、技术或事件的产业关联" /></Field>
        <Field label="别名（逗号分隔）"><Input value={aliases} onChange={(event) => setAliases(event.target.value)} maxLength={2000} placeholder="例如：品牌简称、英文名称" /></Field>
        {editing && <Field label="状态"><Select value={active ? "true" : "false"} onChange={(event) => setActive(event.target.value === "true")}><option value="true">启用</option><option value="false">停用</option></Select></Field>}
      </ReasonDialog>
      <ReasonDialog open={!!toggleEntity} title={`${toggleEntity?.active ? "停用" : "恢复"}实体 · ${toggleEntity?.name ?? ""}`} description={toggleEntity?.active ? "实体停用后会从公共图谱和后续 AI 词典隐藏，历史提及与关系证据仍保留。" : "恢复实体后，保留的历史图谱证据会重新显示，并进入后续 AI 词典。"} confirmLabel={toggleEntity?.active ? "停用实体" : "恢复实体"} danger={!!toggleEntity?.active} busy={pending === "entity-toggle"} onClose={() => setToggleEntity(null)} onSubmit={async (reason) => (await run("PATCH", `/api/admin/entities/${encodeURIComponent(toggleEntity!.id)}`, { active: !toggleEntity!.active, reason }, { label: "entity-toggle", success: toggleEntity!.active ? "实体已停用" : "实体已恢复" })) !== null} />
    </AdminPage>
  );
}
