import { PageDesc, TierBadge } from "../components/ui";

const REPORTS = [
  { title: "新能源汽车行业周报 · 2026年第41周", period: "10-05 ~ 10-11", entities: ["比亚迪", "特斯拉", "宁德时代"], tier: "premium", source: "auto" as const },
  { title: "新能源汽车行业周报 · 2026年第40周", period: "09-28 ~ 10-04", entities: ["小鹏", "理想"], tier: "premium", source: "manual" as const },
  { title: "固态电池专题周报 · 2026年第40周", period: "09-28 ~ 10-04", entities: [], tier: "diamond", source: "manual" as const },
];

export default function Weekly() {
  return (
    <div>
      <PageDesc>独立深度报道 · 支持运营后台手动发布与自动采集 · 可关联实体</PageDesc>
      <div className="grid gap-4">
        {REPORTS.map((r) => (
          <article key={r.title} className="card p-5 flex items-start justify-between">
            <div>
              <div className="text-xs text-slate-400 flex items-center gap-2">
                {r.period} · {r.source === "auto" ? "自动采集" : "人工编撰"} <TierBadge tier={r.tier} />
              </div>
              <h3 className="font-bold text-lg mt-1">{r.title}</h3>
              {r.entities.length > 0 && (
                <div className="flex gap-2 mt-2">
                  {r.entities.map((e) => (
                    <span key={e} className="badge bg-slate-100 text-slate-600">{e}</span>
                  ))}
                </div>
              )}
            </div>
            <button className="text-sm text-brand-600 hover:underline shrink-0">阅读 →</button>
          </article>
        ))}
      </div>
    </div>
  );
}
