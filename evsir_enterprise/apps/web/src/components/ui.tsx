export function PageDesc({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-slate-500 mb-6">{children}</p>;
}

export function StatCard({
  label,
  value,
  delta,
  up = true,
}: {
  label: string;
  value: string;
  delta: string;
  up?: boolean;
}) {
  return (
    <div className="card p-5">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="text-3xl font-bold mt-1">{value}</div>
      <div className={`text-xs mt-2 font-medium ${up ? "text-emerald-600" : "text-rose-500"}`}>
        {up ? "▲" : "▼"} {delta}
      </div>
    </div>
  );
}

export function EmptyState({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="card p-12 text-center">
      <div className="text-4xl mb-3">🛰</div>
      <div className="font-bold text-lg">{title}</div>
      <div className="text-sm text-slate-500 mt-2 max-w-md mx-auto">{desc}</div>
    </div>
  );
}

export function TierBadge({ tier }: { tier: string }) {
  const colors: Record<string, string> = {
    free: "bg-slate-100 text-slate-600",
    premium: "bg-brand-50 text-brand-600",
    diamond: "bg-gradient-to-r from-amber-100 to-yellow-100 text-amber-700",
  };
  const names: Record<string, string> = { free: "免费", premium: "高级", diamond: "钻石" };
  return <span className={`badge ${colors[tier] ?? colors.free}`}>{names[tier] ?? tier}</span>;
}
