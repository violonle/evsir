import { useEffect, useState } from "react";
import { Link } from "react-router";
import { buttonClass } from "../../components/ui/Controls";
import type { MembershipPrice, PremiumAccess } from "../../lib/membership.server";

function formatPrice(price: MembershipPrice) {
  return new Intl.NumberFormat("zh-CN", { style: "currency", currency: price.currency }).format(price.amountMinor / 100);
}

function benefits(plan: PremiumAccess["plans"]["free"] | PremiumAccess["plans"]["premium"]) {
  return [
    ...plan.benefits,
    plan.watchlistLimit === null ? "不限数量的观察清单" : `创建最多 ${plan.watchlistLimit} 项观察清单`,
    ...(plan.analystEnabled ? ["AI 分析师与历史分析"] : []),
  ];
}

export function PremiumAccessWall({
  title,
  description,
  returnTo,
  access: initialAccess,
}: {
  title: string;
  description: string;
  returnTo: string;
  access?: PremiumAccess;
}) {
  const [loadedAccess, setLoadedAccess] = useState<PremiumAccess | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (initialAccess) return;
    const controller = new AbortController();
    fetch("/api/membership", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("会员方案暂时无法加载。");
        const data = await response.json() as Omit<PremiumAccess, "allowed">;
        setLoadedAccess({ ...data, allowed: data.membership?.plan === "premium" });
      })
      .catch(() => { if (!controller.signal.aborted) setLoadFailed(true); });
    return () => controller.abort();
  }, [initialAccess]);

  const access = initialAccess ?? loadedAccess;
  if (!access) return <div className="mx-auto my-8 max-w-4xl border border-line bg-surface px-5 py-10 text-center text-[13px] text-ink-3">{loadFailed ? "会员方案暂时无法加载，请稍后重试。" : "正在加载会员方案…"}</div>;

  const freePlan = access.plans.free;
  const premiumPlan = access.plans.premium;
  const monthPrice = access.prices.find((price) => price.billingInterval === "month");
  const yearPrice = access.prices.find((price) => price.billingInterval === "year");
  const signIn = `/sign-in?return=${encodeURIComponent(returnTo)}`;
  const signUp = `/sign-up?return=${encodeURIComponent(returnTo)}`;
  const priceOptions = [
    { interval: "month", label: "月付", hint: "按月订阅", price: monthPrice },
    { interval: "year", label: "年付", hint: "按年订阅", price: yearPrice },
  ] as const;

  return (
    <div className="mx-auto w-full max-w-[var(--page-max-wide)] pb-10">
      <header className="border-b border-line pb-5 pt-5 lg:pt-1">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-4">高级会员专享</p>
        <h1 className="editorial-headline mt-2 text-[27px] leading-tight text-ink sm:text-[31px]">{title}</h1>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-3">{description} 升级高级会员即可使用，并保留公开精选内容的正常浏览。</p>
      </header>

      <div className="mt-6 grid w-full gap-4 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.06fr)_minmax(0,1.06fr)]">
        <section className="flex flex-col border border-line bg-surface p-5">
          <span className="inline-flex self-start bg-bg-sunk px-2.5 py-1 text-[11px] font-medium text-ink-3">{freePlan.displayName}</span>
          <div className="mt-4 text-[25px] font-semibold text-ink">¥0 <span className="text-[12px] font-normal text-ink-4">/ 永久</span></div>
          <p className="mt-1 text-[12px] text-ink-3">{freePlan.description}</p>
          <ul className="mt-4 flex-1 space-y-2 text-[12px] leading-relaxed text-ink-3">{benefits(freePlan).map((item) => <li key={item}>· {item}</li>)}</ul>
          <Link to={access.membership?.plan === "free" ? "/pricing" : signUp} className={`${buttonClass("secondary")} mt-5 w-full justify-center`}>{access.membership?.plan === "free" ? "当前免费方案" : "免费注册"}</Link>
        </section>

        {priceOptions.map((option) => (
          <section key={option.interval} className={`flex flex-col border p-6 ${option.interval === "year" ? "border-ink bg-surface" : "border-line bg-surface"}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex bg-bg-sunk px-2.5 py-1 text-[11px] font-medium text-ink-3">高级会员 · {option.label}</span>
              {option.interval === "year" && <span className="text-[10px] font-semibold text-accent">年度方案</span>}
            </div>
            <div className="mt-4 text-[25px] font-semibold text-ink">{option.price ? `${formatPrice(option.price)} / ${option.interval === "year" ? "年" : "月"}` : "订阅金额待配置"}</div>
            <p className="mt-1 text-[12px] text-ink-3">{premiumPlan.description} · {option.hint}</p>
            <ul className="mt-4 flex-1 space-y-2 text-[12px] leading-relaxed text-ink-3">{benefits(premiumPlan).map((item) => <li key={item}>· {item}</li>)}</ul>
            {access.membership?.plan === "premium" ? (
              <span className="mt-5 rounded-control bg-accent-soft px-3 py-2 text-center text-[12px] text-accent">高级会员权益已启用</span>
            ) : access.enabled && option.price ? (
              <Link to={`/pricing?billing=${option.interval}`} className={`${buttonClass("primary")} mt-5 w-full justify-center`}>选择{option.label}</Link>
            ) : (
              <span className="mt-5 rounded-control bg-bg-sunk px-3 py-2 text-center text-[12px] text-ink-4">会员购买尚未开放</span>
            )}
          </section>
        ))}
      </div>

      {!access.membership && <div className="mt-4 text-center text-[12px] text-ink-4">已有账户？<Link to={signIn} className="ml-1 text-accent hover:underline">登录后继续</Link></div>}
    </div>
  );
}
