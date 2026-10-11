import { useState } from "react";
import { api } from "../lib/api";

/* 定制方案表单：标题 / 关键字 / 信源（可选）/ 更新周期 / 心愿单 */

const CYCLES = [
  { key: "realtime", label: "实时" },
  { key: "daily", label: "每日" },
  { key: "weekly", label: "每周" },
] as const;

const SOURCE_OPTIONS = ["路透", "财联社", "晚点Auto", "36氪", "IT之家", "CarNewsChina", "量子位"];

export default function CustomizeForm({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [kwInput, setKwInput] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [cycle, setCycle] = useState<string>("daily");
  const [wishlist, setWishlist] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const addKeyword = () => {
    const kw = kwInput.trim();
    if (kw && !keywords.includes(kw) && keywords.length < 20) {
      setKeywords([...keywords, kw]);
      setKwInput("");
    }
  };

  const toggleSource = (s: string) => {
    setSources(sources.includes(s) ? sources.filter((x) => x !== s) : [...sources, s]);
  };

  const submit = async () => {
    if (!title.trim()) { setError("请填写方案标题"); return; }
    if (!keywords.length) { setError("请至少添加一个关键字"); return; }
    setSaving(true);
    setError("");
    const plan = await api.createCustomPlan({
      title: title.trim(), keywords, sources, updateCycle: cycle, wishlist: wishlist.trim() || null,
    });
    setSaving(false);
    if (plan) onDone();
    else setError("提交失败，请检查网络或登录状态后重试");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} />
      <div className="relative card w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 lg:p-8 animate-fade-up">
        <div className="flex items-center justify-between mb-1">
          <h2 className="editorial-headline text-[22px]">定制专属信息方案</h2>
          <button onClick={onClose} className="text-ink-4 hover:text-ink text-[18px]">✕</button>
        </div>
        <p className="text-[12.5px] text-ink-4 mb-6">告诉我们你关心什么，剩下的交给 EVSir</p>

        <div className="space-y-5">
          <div>
            <label className="text-[13px] font-semibold block mb-1.5">方案标题 <span className="text-hot">*</span></label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="如：固态电池追踪、欧洲出海日报" className="field" />
          </div>

          <div>
            <label className="text-[13px] font-semibold block mb-1.5">关键字 <span className="text-hot">*</span></label>
            <div className="flex gap-2">
              <input
                value={kwInput} onChange={(e) => setKwInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addKeyword())}
                placeholder="输入关键字后回车添加，如：宁德时代" className="field"
              />
              <button onClick={addKeyword} className="btn-ghost shrink-0">添加</button>
            </div>
            {keywords.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {keywords.map((k) => (
                  <span key={k} className="badge bg-accent-soft text-accent-ink">
                    {k}
                    <button onClick={() => setKeywords(keywords.filter((x) => x !== k))} className="ml-1 hover:text-hot">×</button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="text-[13px] font-semibold block mb-1.5">信源 <span className="text-ink-4 font-normal">（可选，不选则全网）</span></label>
            <div className="flex flex-wrap gap-2">
              {SOURCE_OPTIONS.map((s) => (
                <button
                  key={s} onClick={() => toggleSource(s)}
                  className={`cat-tab ${sources.includes(s) ? "active" : ""}`}
                >{s}</button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[13px] font-semibold block mb-1.5">更新周期</label>
            <div className="flex gap-2">
              {CYCLES.map((c) => (
                <button key={c.key} onClick={() => setCycle(c.key)} className={`cat-tab ${cycle === c.key ? "active" : ""}`}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[13px] font-semibold block mb-1.5">心愿单 <span className="text-ink-4 font-normal">（希望增加哪些信源，有什么想法）</span></label>
            <textarea
              value={wishlist} onChange={(e) => setWishlist(e.target.value)} rows={3}
              placeholder="比如：希望覆盖欧洲本地媒体、想要每周一份英文摘要……" className="field"
            />
          </div>

          {error && <p className="text-[12.5px] text-hot">{error}</p>}

          <div className="flex gap-2.5 pt-1">
            <button onClick={submit} disabled={saving} className="btn-primary flex-1 !py-2.5">
              {saving ? "提交中…" : "开始定制"}
            </button>
            <button onClick={onClose} className="btn-ghost !py-2.5">取消</button>
          </div>
        </div>
      </div>
    </div>
  );
}
