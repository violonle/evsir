/* 账单订阅 */

export default function Billing() {
  return (
    <div className="max-w-3xl">
      <p className="text-[13px] text-ink-4 mb-5">方案 · 席位 · 对公发票</p>
      <div className="card p-6 mb-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="editorial-headline text-[19px]">企业版</div>
            <div className="text-[12.5px] text-ink-4 mt-1">5 席位 · 2026-10-01 ~ 2027-09-30 · 对公年付</div>
          </div>
          <span className="badge bg-[var(--ok-ink)]/10 text-ok-ink">生效中</span>
        </div>
        <div className="flex gap-2.5 mt-5">
          <button className="btn-primary !text-[13px]">加购席位</button>
          <button className="btn-ghost !text-[13px]">申请发票</button>
        </div>
      </div>
      <div className="card p-6">
        <h3 className="section-title !text-[15px] mb-3">账单记录</h3>
        <div className="flex justify-between py-2.5 border-b border-line-soft text-[13px]">
          <span>企业版年费（5席位）· 对公转账</span>
          <span className="text-ink-4"><span className="num">2026-10-01</span> · <span className="text-ok-ink">已到账</span></span>
        </div>
      </div>
    </div>
  );
}
