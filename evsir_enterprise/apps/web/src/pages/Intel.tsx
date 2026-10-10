import { PageDesc, TierBadge } from "../components/ui";

const ITEMS = [
  { title: "欧盟拟对中国产电动车反补贴终裁税率微调，11月投票", source: "路透", cat: "政策", score: 89, tier: "diamond", reason: "出海欧洲最大政策变量落地前夜，直接决定2027年各品牌欧洲价格带。" },
  { title: "比亚迪大汉EV上市，CLTC续航最高1008公里", source: "CarNewsChina", cat: "新车", score: 88, tier: "premium", reason: "旗舰轿车换代定义20-30万纯电轿车竞争基准。" },
  { title: "宁德时代骁遥超级增混电池发布：纯电续航超400km", source: "IT之家", cat: "技术", score: 87, tier: "diamond", reason: "增程/插混电池代际跃升，抬高混动车型纯电续航基线。" },
  { title: "南亚科再上调DRAM合约价，涨幅最高20%", source: "IT之家", cat: "供应链", score: 81, tier: "premium", reason: "存储涨价传导至座舱芯片与智驾域控BOM成本。" },
  { title: "小鹏图灵AI芯片流片成功，单颗算力2250TOPS", source: "量子位", cat: "技术", score: 85, tier: "free", reason: "新势力自研大算力芯片进入量产前夜。" },
];

export default function Intel() {
  return (
    <div>
      <PageDesc>AI 实时评分情报流 · 钻石版可见全部 128 条</PageDesc>
      <div className="flex gap-3 mb-6">
        {["全部", "新车", "供应链", "政策", "技术", "市场"].map((c, i) => (
          <button
            key={c}
            className={`px-4 py-1.5 rounded-full text-sm ${i === 0 ? "bg-ink-900 text-white" : "bg-white border border-slate-200 hover:border-brand-500"}`}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="space-y-4">
        {ITEMS.map((it) => (
          <article key={it.title} className="card p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs text-slate-400 flex items-center gap-2">
                  {it.source} · {it.cat} <TierBadge tier={it.tier} />
                </div>
                <h3 className="font-bold mt-1">{it.title}</h3>
                <p className="text-sm text-slate-500 mt-2">
                  <span className="text-brand-600 font-medium">推荐理由：</span>
                  {it.reason}
                </p>
              </div>
              <div className="text-2xl font-bold text-brand-600 shrink-0">{it.score}</div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
