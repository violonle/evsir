import { NavLink } from "react-router";
import { cn } from "../../lib/utils";

const ITEMS = [
  { to: "/admin/models", label: "模型配置与调用" },
  { to: "/admin/models/catalog", label: "供应商与模型目录" },
  { to: "/admin/models/evaluation", label: "评测与 SelectBench" },
];

export function ModelWorkspaceNav() {
  return (
    <div className="flex items-center gap-1 border-b border-border pb-px mb-6">
      {ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/admin/models"}
          className={({ isActive }) =>
            cn(
              "inline-flex items-center justify-center whitespace-nowrap border-b-2 px-3 pb-2.5 pt-1 text-sm font-medium transition-all cursor-pointer",
              isActive
                ? "border-primary text-foreground font-semibold"
                : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
            )
          }
        >
          {item.label}
        </NavLink>
      ))}
    </div>
  );
}
