/* 专家专栏：新闻信息流 + 头条
   注：文章上传在项目所有方运营管理后台进行，不在 B 端 */

const HEADLINE = {
  expert: "陈默",
  expertTitle: "前车企战略总监",
  title: "欧盟反补贴终裁前夜：中国车企欧洲定价的三种剧本",
  excerpt: "终裁税率微调背后，是欧盟内部的分歧与妥协。对中国车企而言，真正的考验不是税率本身，而是如何在未来五年里重构欧洲的定价体系与供应链布局。本文推演三种定价剧本及其财务影响。",
  time: "2小时前",
  entities: ["比亚迪", "上汽", "吉利"],
};

const ARTICLES = [
  { expert: "林晚", expertTitle: "电池行业资深研究员", title: "固态电池量产时间表重估：2027 还是 2030？", time: "昨天", entities: ["宁德时代", "丰田"], excerpt: "设备厂商的订单是最诚实的先行指标……" },
  { expert: "周行", expertTitle: "智能驾驶连续创业者", title: "端到端智驾的 B 端落地：Robotaxi 成本模型拆解", time: "3天前", entities: ["小鹏", "特斯拉"], excerpt: "去掉安全员之后，单公里成本才能真正打下来……" },
  { expert: "陈默", expertTitle: "前车企战略总监", title: "价格战进入下半场：谁在为份额买单", time: "5天前", entities: ["比亚迪", "吉利"], excerpt: "单车利润与市占率的跷跷板，正在向头部集中……" },
  { expert: "林晚", expertTitle: "电池行业资深研究员", title: "骁遥电池发布之后，增混市场的技术基线变了", time: "1周前", entities: ["宁德时代"], excerpt: "400km 纯电续航意味着增程车的使用逻辑被重写……" },
];

const EXPERTS = [
  { name: "陈默", title: "前车企战略总监", tags: ["出海", "战略"], count: 12 },
  { name: "林晚", title: "电池行业资深研究员", tags: ["三电", "供应链"], count: 8 },
  { name: "周行", title: "智能驾驶连续创业者", tags: ["智驾", "AI"], count: 6 },
];

export default function ExpertColumn() {
  return (
    <div>
      {/* 头条 */}
      <article className="card overflow-hidden mb-6 cursor-pointer card-hover">
        <div className="p-6 lg:p-8">
          <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] text-hot mb-3">
            <span className="live-dot" /> 头条
          </div>
          <h2 className="editorial-headline text-[26px] lg:text-[32px] leading-[1.4] text-ink hover:text-accent">
            {HEADLINE.title}
          </h2>
          <p className="mt-3 text-[14px] leading-[1.8] text-ink-3 max-w-3xl">{HEADLINE.excerpt}</p>
          <div className="mt-4 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-accent text-white flex items-center justify-center text-[14px] font-semibold">
              {HEADLINE.expert[0]}
            </div>
            <div className="text-[12.5px]">
              <span className="font-semibold text-ink">{HEADLINE.expert}</span>
              <span className="text-ink-4 ml-1.5">{HEADLINE.expertTitle} · {HEADLINE.time}</span>
            </div>
            <div className="flex gap-1.5 ml-2">
              {HEADLINE.entities.map((e) => <span key={e} className="badge bg-bg-sunk text-ink-3">{e}</span>)}
            </div>
          </div>
        </div>
      </article>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_280px]">
        {/* 信息流 */}
        <div className="space-y-4 min-w-0">
          {ARTICLES.map((a) => (
            <article key={a.title} className="card card-hover p-5 cursor-pointer">
              <div className="flex items-center gap-2.5 text-[12px] text-ink-4">
                <span className="font-semibold text-ink-2">{a.expert}</span>
                <span>{a.expertTitle}</span>·<span>{a.time}</span>
              </div>
              <h3 className="mt-1.5 text-[16px] font-bold leading-[1.55] text-ink hover:text-accent">{a.title}</h3>
              <p className="mt-1 text-[13px] text-ink-3 line-clamp-1">{a.excerpt}</p>
              <div className="flex gap-1.5 mt-2">
                {a.entities.map((e) => <span key={e} className="badge bg-bg-sunk text-ink-3">{e}</span>)}
              </div>
            </article>
          ))}
        </div>
        {/* 专栏作者 */}
        <aside>
          <h3 className="section-title !text-[15px] mb-3">专栏作者</h3>
          <div className="space-y-3">
            {EXPERTS.map((e) => (
              <div key={e.name} className="card p-4 cursor-pointer card-hover">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-accent text-white flex items-center justify-center font-semibold">{e.name[0]}</div>
                  <div>
                    <div className="font-bold text-[13.5px]">{e.name}</div>
                    <div className="text-[11px] text-ink-4">{e.title} · {e.count} 篇</div>
                  </div>
                </div>
                <div className="flex gap-1.5 mt-2.5">
                  {e.tags.map((t) => <span key={t} className="badge bg-accent-soft text-accent-ink">{t}</span>)}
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
