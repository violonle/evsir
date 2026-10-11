import { useState } from "react";

/* 报告中心：日报 / 周报 / 月报移植自 C 端（同一数据管道，直接复用）；
   精选周报为 B 端独立报道（运营后台管理发布，可关联实体） */

const TABS = [
  { key: "daily", label: "日报" },
  { key: "weekly", label: "周报" },
  { key: "monthly", label: "月报" },
  { key: "featured", label: "精选周报" },
] as const;

const REPORTS: Record<string, { title: string; date: string; desc: string; tag?: string }[]> = {
  daily: [
    { title: "新能源汽车日报 · 10月11日", date: "2026-10-11", desc: "欧盟反补贴终裁前瞻、大汉EV上市、骁遥电池发布等 23 条精选" },
    { title: "新能源汽车日报 · 10月10日", date: "2026-10-10", desc: "小鹏图灵芯片流片、存储涨价传导等 19 条精选" },
  ],
  weekly: [
    { title: "新能源汽车周报 · 第41周", date: "10-05 ~ 10-11", desc: "本周 128 条精选 · 12 个趋势信号 · 出海政策专题" },
    { title: "新能源汽车周报 · 第40周", date: "09-28 ~ 10-04", desc: "本周 115 条精选 · 固态电池专题" },
  ],
  monthly: [
    { title: "新能源汽车月报 · 2026年9月", date: "2026-09", desc: "9月销量全景、价格战复盘、Q4展望" },
    { title: "新能源汽车月报 · 2026年8月", date: "2026-08", desc: "8月销量全景、新技术路线梳理" },
  ],
  featured: [
    { title: "出海欧洲专题周报 · 第41周", date: "10-05 ~ 10-11", desc: "运营编撰 · 关联实体：比亚迪、上汽、吉利", tag: "人工编撰" },
    { title: "固态电池专题周报 · 第40周", date: "09-28 ~ 10-04", desc: "自动采集 + 人工编撰 · 关联实体：宁德时代、丰田", tag: "自动采集" },
  ],
};

export default function Reports() {
  const [tab, setTab] = useState<string>("daily");
  return (
    <div>
      <p className="text-[13px] text-ink-4 mb-5">
        日报 / 周报 / 月报由 C 端同一报告管道生成，B 端直接复用 · 精选周报为运营独立编撰
      </p>
      <div className="flex gap-2 mb-6">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={`cat-tab ${tab === t.key ? "active" : ""}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="space-y-4">
        {REPORTS[tab].map((r) => (
          <article key={r.title} className="card card-hover p-5 cursor-pointer">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-[11.5px] text-ink-4 flex items-center gap-2">
                  <span className="num">{r.date}</span>
                  {r.tag && <span className="badge bg-accent-soft text-accent-ink">{r.tag}</span>}
                </div>
                <h3 className="editorial-headline text-[19px] mt-1">{r.title}</h3>
                <p className="text-[13px] text-ink-3 mt-1.5">{r.desc}</p>
              </div>
              <span className="text-[13px] text-accent-ink shrink-0">阅读 →</span>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
