import { PageDesc } from "../components/ui";

export default function DataService() {
  return (
    <div>
      <PageDesc>钻石 / 企业版数据接入 · API Key · MCP · 导出 · 用量</PageDesc>
      <div className="grid grid-cols-2 gap-5">
        <div className="card p-5">
          <div className="font-bold mb-3">API Key 管理</div>
          <div className="rounded-xl bg-slate-50 p-4 font-mono text-sm flex items-center justify-between">
            <span>evk_3f8a…9c2d</span>
            <span className="badge bg-emerald-100 text-emerald-700">生效中</span>
          </div>
          <div className="text-xs text-slate-400 mt-2">创建于 10-01 · 限流 60 次/分钟 · scopes: intel:read, reports:read</div>
          <button className="mt-3 text-sm text-brand-600 hover:underline">+ 新建 Key</button>
        </div>
        <div className="card p-5">
          <div className="font-bold mb-3">MCP 接入</div>
          <p className="text-sm text-slate-500">将 EVSir 情报能力接入你的智能体（Claude / Codex）：</p>
          <div className="rounded-xl bg-ink-900 text-slate-200 font-mono text-xs p-4 mt-3 overflow-x-auto">
            {"{"}<br />
            &nbsp;&nbsp;"mcpServers": {"{"}<br />
            &nbsp;&nbsp;&nbsp;&nbsp;"evsir": {"{"}<br />
            &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;"url": "https://api.evsir.vip/mcp",<br />
            &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;"headers": {"{"} "Authorization": "Bearer evk_…" {"}"}<br />
            &nbsp;&nbsp;&nbsp;&nbsp;{"}"}<br />
            &nbsp;&nbsp;{"}"}<br />
            {"}"}
          </div>
        </div>
        <div className="card p-5">
          <div className="font-bold mb-3">数据导出</div>
          <div className="flex gap-2">
            <button className="px-4 py-2 rounded-lg border border-slate-200 text-sm hover:border-brand-500">导出 CSV</button>
            <button className="px-4 py-2 rounded-lg border border-slate-200 text-sm hover:border-brand-500">导出 Excel</button>
          </div>
          <div className="text-xs text-slate-400 mt-2">按当前筛选条件导出可见情报</div>
        </div>
        <div className="card p-5">
          <div className="font-bold mb-3">本月用量</div>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">API 调用</span><span className="font-mono">12,480 / 50,000</span></div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-brand-500 rounded-full" style={{ width: "25%" }} /></div>
            <div className="flex justify-between"><span className="text-slate-500">AI 分析师</span><span className="font-mono">2 / 50 次</span></div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-brand-500 rounded-full" style={{ width: "4%" }} /></div>
          </div>
        </div>
      </div>
    </div>
  );
}
