import { NavLink } from "react-router";

const ITEMS = [
  { to: "/admin/models", label: "模型配置与调用" },
  { to: "/admin/models/catalog", label: "供应商与模型" },
  { to: "/admin/models/evaluation", label: "评测与 SelectBench" },
];

export function ModelWorkspaceNav() {
  return (
    <nav aria-label="模型管理" className="mb-5 flex gap-5 border-b border-line">
      {ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/admin/models"}
          className={({ isActive }) => `-mb-px border-b-2 px-0.5 pb-2 text-[13px] transition-colors ${isActive ? "border-accent font-medium text-ink" : "border-transparent text-ink-3 hover:text-ink"}`}
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
