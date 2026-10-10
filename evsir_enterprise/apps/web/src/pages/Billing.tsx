import { PageDesc } from "../components/ui";

export default function Billing() {
  return (
    <div className="max-w-3xl">
      <PageDesc>方案 · 席位 · 对公发票</PageDesc>
      <div className="card p-6 mb-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-bold text-lg">企业版</div>
            <div className="text-sm text-slate-500 mt-1">5 席位 · 2026-10-01 ~ 2027-09-30 · 对公年付</div>
          </div>
          <span className="badge bg-emerald-100 text-emerald-700">生效中</span>
        </div>
        <div className="flex gap-3 mt-5">
          <button className="px-4 py-2 rounded-lg bg-ink-900 text-white text-sm">加购席位</button>
          <button className="px-4 py-2 rounded-lg border border-slate-200 text-sm">申请发票</button>
        </div>
      </div>
      <div className="card p-6">
        <div className="font-bold mb-4">账单记录</div>
        <div className="space-y-3 text-sm">
          <div className="flex justify-between py-2 border-b border-slate-100">
            <span>企业版年费（5席位）· 对公转账</span>
            <span className="text-slate-500">2026-10-01 · <span className="text-emerald-600">已到账</span></span>
          </div>
        </div>
      </div>
    </div>
  );
}
