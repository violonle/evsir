/* 数据服务：API Key · MCP · 导出 · 用量 */

export default function DataService() {
  return (
    <div>
      <p className="text-[13px] text-ink-4 mb-5">钻石 / 企业版数据接入 · 仅管理员可见</p>
      <div className="grid md:grid-cols-2 gap-4">
        <div className="card p-5">
          <h3 className="section-title !text-[15px] mb-3">API Key 管理</h3>
          <div className="well rounded-[10px] p-3.5 font-mono text-[13px] flex items-center justify-between">
            <span>evk_3f8a…9c2d</span>
            <span className="badge bg-[var(--ok-ink)]/10 text-ok-ink">生效中</span>
          </div>
          <div className="text-[11.5px] text-ink-4 mt-2">创建于 10-01 · 限流 60 次/分钟 · scopes: intel:read, reports:read</div>
          <button className="btn-ghost mt-3 !text-[12.5px]">+ 新建 Key</button>
        </div>
        <div className="card p-5">
          <h3 className="section-title !text-[15px] mb-3">MCP 接入</h3>
          <p className="text-[13px] text-ink-3">将 EVSir 情报能力接入你的智能体：</p>
          <div className="rounded-[10px] bg-ink text-[12px] font-mono text-[#c8d4d0] p-4 mt-3 overflow-x-auto leading-[1.7]">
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
          <h3 className="section-title !text-[15px] mb-3">数据导出</h3>
          <div className="flex gap-2">
            <button className="btn-ghost !text-[12.5px]">导出 CSV</button>
            <button className="btn-ghost !text-[12.5px]">导出 Excel</button>
          </div>
          <div className="text-[11.5px] text-ink-4 mt-2">按当前筛选条件导出可见情报</div>
        </div>
        <div className="card p-5">
          <h3 className="section-title !text-[15px] mb-3">本月用量</h3>
          <div className="space-y-3 text-[13px]">
            <div>
              <div className="flex justify-between mb-1"><span className="text-ink-3">API 调用</span><span className="num">12,480 / 50,000</span></div>
              <div className="h-1.5 rounded-full bg-bg-sunk overflow-hidden"><div className="h-full bg-accent rounded-full" style={{ width: "25%" }} /></div>
            </div>
            <div>
              <div className="flex justify-between mb-1"><span className="text-ink-3">AI 分析师</span><span className="num">2 / 50 次</span></div>
              <div className="h-1.5 rounded-full bg-bg-sunk overflow-hidden"><div className="h-full bg-accent rounded-full" style={{ width: "4%" }} /></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
