/* 组织管理：成员与席位 · 分公司 · 角色与数据权限 */

const MEMBERS = [
  { name: "张伟", email: "zhang@demo.com", role: "企业主", tier: "钻石", branch: "总部" },
  { name: "李娜", email: "li@demo.com", role: "管理员", tier: "钻石", branch: "总部" },
  { name: "王强", email: "wang@demo.com", role: "成员", tier: "高级", branch: "上海分公司" },
  { name: "刘洋", email: "liu@demo.com", role: "只读", tier: "高级", branch: "上海分公司" },
];

export default function Org() {
  return (
    <div>
      <p className="text-[13px] text-ink-4 mb-5">成员与席位 · 分公司 · 角色与数据权限（企业版默认 5 席位）</p>
      <div className="grid grid-cols-3 gap-4 mb-5">
        <div className="card p-5">
          <div className="text-[12.5px] text-ink-4">席位使用</div>
          <div className="num text-[30px] font-bold mt-1">4 <span className="text-[15px] text-ink-4 font-normal">/ 5</span></div>
          <button className="text-[12.5px] text-accent-ink hover:underline mt-1.5">+ 加购席位</button>
        </div>
        <div className="card p-5">
          <div className="text-[12.5px] text-ink-4">分公司</div>
          <div className="num text-[30px] font-bold mt-1">2</div>
          <div className="text-[11.5px] text-ink-4 mt-1.5">总部 · 上海分公司</div>
        </div>
        <div className="card p-5">
          <div className="text-[12.5px] text-ink-4">本月新增成员</div>
          <div className="num text-[30px] font-bold mt-1">1</div>
        </div>
      </div>
      <div className="card p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="section-title !text-[15px]">成员列表</h3>
          <button className="btn-primary !py-1.5 !text-[12.5px]">+ 邀请成员</button>
        </div>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-ink-4 border-b border-line">
              <th className="py-2.5 font-medium">姓名</th><th className="font-medium">邮箱</th><th className="font-medium">分公司</th><th className="font-medium">角色</th><th className="font-medium">数据权限</th><th className="font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {MEMBERS.map((m) => (
              <tr key={m.email} className="border-b border-line-soft last:border-0">
                <td className="py-3 font-medium">{m.name}</td>
                <td className="text-ink-3">{m.email}</td>
                <td>{m.branch}</td>
                <td><span className="badge bg-bg-sunk text-ink-3">{m.role}</span></td>
                <td><span className={`badge ${m.tier === "钻石" ? "bg-amber-100 text-amber-800" : "bg-accent-soft text-accent-ink"}`}>{m.tier}</span></td>
                <td><button className="text-accent-ink hover:underline">设置</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
