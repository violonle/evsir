import { PageDesc, TierBadge } from "../components/ui";

const EXPERTS = [
  { name: "陈默", title: "前车企战略总监", org: "独立分析师", tags: ["出海", "战略"], articles: 12 },
  { name: "林晚", title: "电池行业资深研究员", org: "某券商研究所", tags: ["三电", "供应链"], articles: 8 },
];

const ARTICLES = [
  { expert: "陈默", title: "欧盟反补贴终裁前夜：中国车企欧洲定价的三种剧本", time: "2小时前", tier: "diamond", entities: ["比亚迪", "上汽"] },
  { expert: "林晚", title: "固态电池量产时间表重估：2027 还是 2030？", time: "昨天", tier: "premium", entities: ["宁德时代", "丰田"] },
];

export default function Experts() {
  return (
    <div>
      <PageDesc>行业专家深度解读 · 专栏观点 · 关联公司实体</PageDesc>
      <div className="grid grid-cols-2 gap-5 mb-6">
        {EXPERTS.map((e) => (
          <div key={e.name} className="card p-5 flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white flex items-center justify-center text-xl font-bold">
              {e.name[0]}
            </div>
            <div className="flex-1">
              <div className="font-bold">{e.name} <span className="text-xs font-normal text-slate-400 ml-1">{e.title}</span></div>
              <div className="text-xs text-slate-500">{e.org} · {e.articles} 篇解读</div>
              <div className="flex gap-1.5 mt-1.5">
                {e.tags.map((t) => <span key={t} className="badge bg-brand-50 text-brand-600">{t}</span>)}
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-4">
        {ARTICLES.map((a) => (
          <article key={a.title} className="card p-5">
            <div className="text-xs text-slate-400 flex items-center gap-2">{a.expert} · {a.time} <TierBadge tier={a.tier} /></div>
            <h3 className="font-bold text-lg mt-1">{a.title}</h3>
            <div className="flex gap-2 mt-2">
              {a.entities.map((e) => <span key={e} className="badge bg-slate-100 text-slate-600">{e}</span>)}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
