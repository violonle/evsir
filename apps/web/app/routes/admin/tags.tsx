import { SITE } from "@evsir/industry/site";
import { useState } from "react";
import { Form, useSearchParams } from "react-router";
import type { Route } from "./+types/tags";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj, num } from "../../features/admin/format";
import { AdminPage, Badge, Button, Card, DataTable, Field, Input, Pager, ReasonDialog, Select, Stat } from "../../features/admin/ui";

interface EditorialTag {
  id: number;
  name: string;
  aliases: string[];
  active: boolean;
  position: number;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}
interface TagData { page: number; limit: number; total: number; tags: EditorialTag[] }

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  return adminGet<TagData>(request, `/api/admin/tags${url.search}`);
}

export const meta: Route.MetaFunction = () => [{ title: `标签管理 · ${SITE.name} 后台` }];

export default function TagsAdmin({ loaderData }: Route.ComponentProps) {
  const [sp] = useSearchParams();
  const { run, pending } = useAdminAction();
  const [editing, setEditing] = useState<EditorialTag | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [name, setName] = useState("");
  const [aliases, setAliases] = useState("");
  const [position, setPosition] = useState("1000");
  const [active, setActive] = useState(true);

  function beginCreate() {
    setEditing(null);
    setEditorOpen(true);
    setName("");
    setAliases("");
    setPosition("1000");
    setActive(true);
  }
  function beginEdit(tag: EditorialTag) {
    setEditing(tag);
    setEditorOpen(true);
    setName(tag.name);
    setAliases(tag.aliases.join("，"));
    setPosition(String(tag.position));
    setActive(tag.active);
  }
  const aliasList = () => aliases.split(/[,，\n]/).map((alias) => alias.trim()).filter(Boolean);

  return (
    <AdminPage title="标签管理" subtitle="维护后续 AI 分析使用的主题标签与同义词。公司、品牌、产品、技术等图谱实体请在“实体管理”维护。" actions={<Button tone="primary" onClick={beginCreate}>新增标签</Button>}>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="标签词条" value={num(loaderData.total)} />
        <Stat label="启用" value={num(loaderData.tags.filter((tag) => tag.active).length)} />
        <Stat label="本页内容使用量" value={num(loaderData.tags.reduce((sum, tag) => sum + tag.usageCount, 0))} />
      </div>
      <Card pad={false}>
        <Form method="get" className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder="搜索标签或同义词" aria-label="搜索标签" className="max-w-md" />
          <Select name="active" defaultValue={sp.get("active") ?? ""} aria-label="标签状态" className="!w-auto">
            <option value="">全部状态</option><option value="true">启用</option><option value="false">停用</option>
          </Select>
          <Button type="submit" tone="primary">筛选</Button>
          <span className="ml-auto text-[12px] text-ink-4">共 {num(loaderData.total)} 个</span>
        </Form>
        <DataTable
          rows={loaderData.tags}
          rowKey={(tag) => tag.id}
          empty="还没有主题标签。新增或启用标签后，它会进入后续 AI 分析的词典。"
          columns={[
            { key: "tag", label: "标签", render: (tag) => <div><div className="font-medium text-ink">{tag.name}</div><div className="mt-0.5 text-[11.5px] text-ink-4">{tag.aliases.length ? `同义词：${tag.aliases.join("、")}` : "暂无同义词"}</div></div> },
            { key: "usage", label: "当前文章使用", align: "right", render: (tag) => num(tag.usageCount) },
            { key: "status", label: "状态", render: (tag) => <Badge tone={tag.active ? "ok" : "muted"}>{tag.active ? "启用" : "停用"}</Badge> },
            { key: "updated", label: "更新时间", render: (tag) => <span className="num whitespace-nowrap text-[12px]">{bj(tag.updatedAt, true)}</span> },
            { key: "actions", label: "操作", render: (tag) => <Button size="sm" onClick={() => beginEdit(tag)}>编辑</Button> },
          ]}
        />
      </Card>
      <Pager page={loaderData.page} hasMore={loaderData.page * loaderData.limit < loaderData.total} />

      <ReasonDialog open={editorOpen} title={editing ? `编辑标签 · ${editing.name}` : "新增主题标签"} description="保存后影响新一轮 AI 分析；历史分析及已生成日报保留原始标签。停用标签会阻止后续分析继续使用它。" confirmLabel={editing ? "保存标签" : "创建标签"} busy={pending === "tag-save"} onClose={() => { setEditorOpen(false); setEditing(null); setName(""); }} onSubmit={async (reason) => {
        const body = { name, aliases: aliasList(), active, position: Number(position), reason };
        const method = editing ? "PATCH" : "POST";
        const path = editing ? `/api/admin/tags/${editing.id}` : "/api/admin/tags";
        return (await run(method, path, body, { label: "tag-save", success: editing ? "标签已更新" : "标签已创建" })) !== null;
      }}>
        <Field label="标签名称"><Input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={60} placeholder="例如：智能驾驶" /></Field>
        <Field label="同义词（用逗号分隔）"><Input value={aliases} onChange={(event) => setAliases(event.target.value)} maxLength={1200} placeholder="例如：智驾、辅助驾驶" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="状态"><Select value={active ? "true" : "false"} onChange={(event) => setActive(event.target.value === "true")}><option value="true">启用</option><option value="false">停用</option></Select></Field>
          <Field label="排序"><Input type="number" min="0" max="100000" value={position} onChange={(event) => setPosition(event.target.value)} /></Field>
        </div>
      </ReasonDialog>
    </AdminPage>
  );
}
