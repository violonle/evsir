import { SITE } from "@evsir/industry/site";
import { Link } from "react-router";
import type { Route } from "./+types/categories";
import { adminGet } from "../../lib/admin.server";
import { num } from "../../features/admin/format";
import { AdminPage, Badge, Card, DataTable, Stat } from "../../features/admin/ui";

interface Category {
  key: string;
  label: string;
  section: string;
  guide: string;
  itemCount: number;
  selectedCount: number;
  eligibleCount: number;
}
interface CategoriesData { editable: false; categories: Category[] }

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<CategoriesData>(request, "/api/admin/categories");
}

export const meta: Route.MetaFunction = () => [{ title: `分类管理 · ${SITE.name} 后台` }];

export default function CategoriesAdmin({ loaderData }: Route.ComponentProps) {
  const categories = loaderData.categories;
  return (
    <AdminPage title="分类管理" subtitle="查看行业分类的内容覆盖与精选数量。分类 key 是行业/API/URL 契约，保持固定。">
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="行业分类" value={num(categories.length)} />
        <Stat label="已精选内容" value={num(categories.reduce((sum, category) => sum + category.selectedCount, 0))} />
        <Stat label="公开内容池" value={num(categories.reduce((sum, category) => sum + category.eligibleCount, 0))} />
      </div>
      <Card pad={false}>
        <DataTable
          rows={categories}
          rowKey={(category) => category.key}
          empty="行业分类来自当前汽车行业配置。"
          columns={[
            { key: "label", label: "分类", render: (category) => <div className="min-w-[180px]"><div className="font-medium text-ink">{category.label}</div><div className="font-mono text-[11px] text-ink-4">{category.key}</div></div> },
            { key: "section", label: "栏目", render: (category) => <Badge>{category.section}</Badge> },
            { key: "guide", label: "范围说明", render: (category) => <span className="min-w-[240px] text-[12.5px] text-ink-3">{category.guide}</span> },
            { key: "items", label: "内容", align: "right", render: (category) => num(category.itemCount) },
            { key: "selected", label: "精选", align: "right", render: (category) => num(category.selectedCount) },
            { key: "eligible", label: "公开池", align: "right", render: (category) => num(category.eligibleCount) },
            { key: "open", label: "", render: (category) => <Link className="whitespace-nowrap text-[12px] text-accent hover:underline" to={`/admin/articles?category=${encodeURIComponent(category.key)}`}>查看内容 →</Link> },
          ]}
        />
      </Card>
    </AdminPage>
  );
}
