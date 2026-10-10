import { PageDesc } from "../components/ui";

const MEMBERS = [
  { name: "张伟", email: "zhang@demo.com", role: "owner", tier: "钻石", branch: "总部" },
  { name: "李娜", email: "li@demo.com", role: "admin", tier: "钻石", branch: "总部" },
  { name: "王强", email: "wang@demo.com", role: "member", tier: "高级", branch: "上海分公司" },
  { name: "刘洋", email: "liu@demo.com", role: "viewer", tier: "高级", branch: "上海分公司" },
];

const ROLE_NAMES: Record<string, string> = { owner: "企业主", admin: "管理员", member: "成员", viewer: "只读" };

export default function Org() {
  return (
    <div>
      <PageDesc>成员与席位 · 分公司 · 角色与数据权限（企业版默认 5 席位）</PageDesc>
      <div className="grid grid-cols-3 gap-5 mb-6">
        <div className="card p-5"><div className="text-sm text-slate-500">席位使用</div><div className="text-3xl font-bold mt-1">4 <span className="text-base text-slate-400">/ 5</span></div><button className="text-sm text-brand-600 hover:underline mt-2">+ 加购席位</button></div>
        <div className="card p-5"><div className="text-sm text-slate-500">分公司</div><div className="text-3xl font-bold mt-1">2</div><div className="text-xs text-slate-400 mt-2">总部 · 上海分公司</div></div>
        <div className="card p-5"><div className="text-sm text-slate-500">本月新增成员</div><div className="text-3xl font-bold mt-1">1</div></div>
      </div>
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="font-bold">成员列表</div>
          <button className="text-sm bg-ink-900 text-white px-4 py-1.5 rounded-lg">+ 邀请成员</button>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-400 border-b border-slate-100">
              <th className="py-2 font-medium">姓名</th><th className="font-medium">邮箱</th><th className="font-medium">分公司</th><th className="font-medium">角色</th><th className="font-medium">数据权限</th><th className="font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {MEMBERS.map((m) => (
              <tr key={m.email} className="border-b border-slate-50 last:border-0">
                <td className="py-3 font-medium">{m.name}</td>
                <td className="text-slate-500">{m.email}</td>
                <td>{m.branch}</td>
                <td><span className="badge bg-slate-100 text-slate-600">{ROLE_NAMES[m.role]}</span></td>
                <td><span className={`badge ${m.tier === "钻石" ? "bg-amber-100 text-amber-700" : "bg-brand-50 text-brand-600"}`}>{m.tier}</span></td>
                <td><button className="text-brand-600 hover:underline">设置</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
