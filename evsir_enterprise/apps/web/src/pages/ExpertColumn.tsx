import { useEffect, useState } from "react";
import { api, type ApiExpert, type ApiExpertArticle } from "../lib/api";

/* 专家专栏：新闻信息流 + 头条
   注：文章上传在项目所有方运营管理后台进行，不在 B 端 */

const FALLBACK_ARTICLES = [
  { expertName: "陈默", title: "欧盟反补贴终裁前夜：中国车企欧洲定价的三种剧本", summary: "终裁税率微调背后，是欧盟内部的分歧与妥协……", entityIds: ["byd", "saic"], publishedAt: "2小时前" },
  { expertName: "林晚", title: "固态电池量产时间表重估：2027 还是 2030？", summary: "设备厂商的订单是最诚实的先行指标……", entityIds: ["catl"], publishedAt: "昨天" },
];

const FALLBACK_EXPERTS = [
  { name: "陈默", title: "前车企战略总监", expertiseTags: ["出海", "战略"] },
  { name: "林晚", title: "电池行业资深研究员", expertiseTags: ["三电", "供应链"] },
];

export default function ExpertColumn() {
  const [experts, setExperts] = useState<(ApiExpert | typeof FALLBACK_EXPERTS[0])[]>(FALLBACK_EXPERTS);
  const [articles, setArticles] = useState<(ApiExpertArticle | typeof FALLBACK_ARTICLES[0])[]>(FALLBACK_ARTICLES);

  useEffect(() => {
    api.experts().then((d) => { if (d && d.length) setExperts(d); });
    api.expertArticles().then((d) => { if (d && d.length) setArticles(d); });
  }, []);

  const [headline, ...rest] = articles;

  return (
    <div>
      {/* 头条 */}
      <article className="card overflow-hidden mb-6 cursor-pointer card-hover">
        <div className="p-6 lg:p-8">
          <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] text-hot mb-3">
            <span className="live-dot" /> 头条
          </div>
          <h2 className="editorial-headline text-[26px] lg:text-[32px] leading-[1.4] text-ink hover:text-accent">
            {headline.title}
          </h2>
          {headline.summary && (
            <p className="mt-3 text-[14px] leading-[1.8] text-ink-3 max-w-3xl">{headline.summary}</p>
          )}
          <div className="mt-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-accent text-white flex items-center justify-center text-[14px] font-semibold">
              {headline.expertName[0]}
            </div>
            <div className="text-[12.5px]">
              <span className="font-semibold text-ink">{headline.expertName}</span>
              {"publishedAt" in headline && headline.publishedAt && (
                <span className="text-ink-4 ml-1.5 num">{String(headline.publishedAt).slice(0, 10)}</span>
              )}
            </div>
            <div className="flex gap-1.5 ml-2">
              {headline.entityIds.map((e) => <span key={e} className="badge bg-bg-sunk text-ink-3">{e}</span>)}
            </div>
          </div>
        </div>
      </article>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-4 min-w-0">
          {rest.map((a) => (
            <article key={a.title} className="card card-hover p-5 cursor-pointer">
              <div className="flex items-center gap-2.5 text-[12px] text-ink-4">
                <span className="font-semibold text-ink-2">{a.expertName}</span>
              </div>
              <h3 className="mt-1.5 text-[16px] font-bold leading-[1.55] text-ink hover:text-accent">{a.title}</h3>
              {a.summary && <p className="mt-1 text-[13px] text-ink-3 line-clamp-1">{a.summary}</p>}
              <div className="flex gap-1.5 mt-2">
                {a.entityIds.map((e) => <span key={e} className="badge bg-bg-sunk text-ink-3">{e}</span>)}
              </div>
            </article>
          ))}
        </div>
        <aside>
          <h3 className="section-title !text-[15px] mb-3">专栏作者</h3>
          <div className="space-y-3">
            {experts.map((e) => (
              <div key={e.name} className="card p-4 cursor-pointer card-hover">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-accent text-white flex items-center justify-center font-semibold">{e.name[0]}</div>
                  <div>
                    <div className="font-bold text-[13.5px]">{e.name}</div>
                    <div className="text-[11px] text-ink-4">{e.title}</div>
                  </div>
                </div>
                <div className="flex gap-1.5 mt-2.5">
                  {e.expertiseTags.map((t) => <span key={t} className="badge bg-accent-soft text-accent-ink">{t}</span>)}
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-ink-4 mt-3 leading-relaxed">专栏文章由运营管理后台统一抓取与上传维护</p>
        </aside>
      </div>
    </div>
  );
}
