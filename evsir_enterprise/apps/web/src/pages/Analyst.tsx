import { useState } from "react";

/* AI 分析师：对话式行业分析 */

export default function Analyst() {
  const [q, setQ] = useState("");
  return (
    <div className="max-w-3xl mx-auto">
      <p className="text-[13px] text-ink-4 mb-5">基于精选信号与趋势报告的 RAG 问答 · 钻石版高配额</p>
      <div className="card p-6 min-h-[440px] flex flex-col">
        <div className="flex-1 space-y-4">
          <div className="well rounded-[10px] p-4 text-[13.5px] leading-[1.75]">
            <div className="font-bold mb-1 text-ink">AI 分析师</div>
            <p className="text-ink-2">你好，我可以基于本周 128 条精选情报、12 个趋势信号回答你的问题。试试问我「欧盟反补贴对出海的影响」。</p>
          </div>
        </div>
        <div className="flex gap-2 mt-4">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="输入你的行业问题…"
            className="field"
          />
          <button className="btn-primary shrink-0">提问</button>
        </div>
        <div className="text-[11.5px] text-ink-4 mt-3">本月剩余 48 / 50 次 · 模型调用受预算熔断保护</div>
      </div>
    </div>
  );
}
