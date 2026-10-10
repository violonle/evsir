import { useState } from "react";
import { PageDesc } from "../components/ui";

export default function Analyst() {
  const [q, setQ] = useState("");
  return (
    <div className="max-w-3xl mx-auto">
      <PageDesc>对话式行业分析 · 基于精选信号与趋势报告的 RAG 问答（钻石版高配额）</PageDesc>
      <div className="card p-6 min-h-[420px] flex flex-col">
        <div className="flex-1 space-y-4">
          <div className="bg-slate-50 rounded-xl p-4 text-sm">
            <div className="font-bold mb-1">AI 分析师</div>
            你好，我可以基于本周 128 条精选情报、12 个趋势信号回答你的问题。试试问我"欧盟反补贴对出海的影响"。
          </div>
        </div>
        <div className="flex gap-2 mt-4">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="输入你的行业问题…"
            className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500"
          />
          <button className="rounded-xl bg-brand-600 text-white px-6 text-sm font-medium hover:bg-brand-700">
            提问
          </button>
        </div>
        <div className="text-xs text-slate-400 mt-3">本月剩余 48 / 50 次 · 模型调用受预算熔断保护</div>
      </div>
    </div>
  );
}
