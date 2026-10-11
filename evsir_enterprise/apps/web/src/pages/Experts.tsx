import { useState } from "react";

/* 专家解读：抓取特定媒体 / 专家文章 + 运营后台定制上传 */

const EXPERTS = [
  { name: "陈默", title: "前车企战略总监", org: "独立分析师", tags: ["出海", "战略"], source: "抓取 · 36氪专栏" },
  { name: "林晚", title: "电池行业资深研究员", org: "券商研究所", tags: ["三电", "供应链"], source: "抓取 · 晚点Auto" },
  { name: "周行", title: "智能驾驶连续创业者", org: "独立", tags: ["智驾", "AI"], source: "运营上传" },
];

const ARTICLES = [
  { expert: "陈默", title: "欧盟反补贴终裁前夜：中国车企欧洲定价的三种剧本", time: "2小时前", entities: ["比亚迪", "上汽"], source: "抓取" },
  { expert: "林晚", title: "固态电池量产时间表重估：2027 还是 2030？", time: "昨天", entities: ["宁德时代", "丰田"], source: "抓取" },
  { expert: "周行", title: "端到端智驾的 B 端落地：Robotaxi 成本模型拆解", time: "3天前", entities: ["小鹏", "特斯拉"], source: "运营上传" },
];

export default function Experts() {
  const [showUpload, setShowUpload] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <p className="text-[13px] text-ink-4">抓取特定媒体与专家专栏 · 运营后台可定制上传</p>
        <button onClick={() => setShowUpload(!showUpload)} className="btn-primary">+ 上传解读</button>
      </div>

      {showUpload && (
        <div className="card p-6 mb-6 animate-fade-up">
          <h3 className="section-title !text-[15px] mb-4">运营后台 · 定制上传</h3>
          <div className="grid gap-3 max-w-xl">
            <input placeholder="文章标题" className="field" />
            <div className="grid grid-cols-2 gap-3">
              <input placeholder="专家姓名" className="field" />
              <input placeholder="关联实体（逗号分隔，可空）" className="field" />
            </div>
            <textarea placeholder="正文（Markdown）" rows={4} className="field" />
            <div className="flex gap-2">
              <button className="btn-primary">发布</button>
              <button className="btn-ghost">存草稿</button>
              <button onClick={() => setShowUpload(false)} className="btn-ghost">取消</button>
            </div>
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-4 mb-6">
        {EXPERTS.map((e) => (
          <div key={e.name} className="card card-hover p-5 cursor-pointer">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-accent text-white flex items-center justify-center text-[18px] font-semibold">
                {e.name[0]}
              </div>
              <div>
                <div className="font-bold text-[14px]">{e.name}</div>
                <div className="text-[11.5px] text-ink-4">{e.title} · {e.org}</div>
              </div>
            </div>
            <div className="flex gap-1.5 mt-3">
              {e.tags.map((t) => <span key={t} className="badge bg-accent-soft text-accent-ink">{t}</span>)}
            </div>
            <div className="text-[11px] text-ink-4 mt-2.5">{e.source}</div>
          </div>
        ))}
      </div>

      <div className="space-y-4">
        {ARTICLES.map((a) => (
          <article key={a.title} className="card card-hover p-5 cursor-pointer">
            <div className="text-[11.5px] text-ink-4 flex items-center gap-2">
              {a.expert} · {a.time}
              <span className={`badge ${a.source === "抓取" ? "bg-bg-sunk text-ink-3" : "bg-accent-soft text-accent-ink"}`}>{a.source}</span>
            </div>
            <h3 className="editorial-headline text-[18px] mt-1.5">{a.title}</h3>
            <div className="flex gap-1.5 mt-2">
              {a.entities.map((e) => <span key={e} className="badge bg-bg-sunk text-ink-3">{e}</span>)}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
