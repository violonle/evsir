import { CheckoutEventNames, initializePaddle, type Paddle } from "@paddle/paddle-js";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { buttonClass } from "../components/ui/Controls";
import { useReader } from "../lib/reader-context";
import { pageMeta } from "../lib/seo";

interface Price {
  id: number;
  plan: "premium";
  billingInterval: "month" | "year";
  amountMinor: number;
  currency: string;
}
interface Plan {
  displayName: string;
  description: string;
  benefits: string[];
  watchlistLimit: number | null;
  analystEnabled: boolean;
}
interface MembershipData {
  enabled: boolean;
  environment: "sandbox" | "production";
  clientToken: string | null;
  prices: Price[];
  plans: Record<"free" | "premium", Plan>;
  membership: { plan: "free" | "premium"; source: "free" | "manual" | "paddle"; expiresAt: string | null; subscriptionStatus: string | null } | null;
}

export function meta() { return pageMeta({ title: "会员方案", description: "选择适合你的汽车行业情报方案。", path: "/pricing" }); }

function priceLabel(price: Price) {
  const amount = new Intl.NumberFormat("zh-CN", { style: "currency", currency: price.currency }).format(price.amountMinor / 100);
  return `${amount} / ${price.billingInterval === "year" ? "年" : "月"}`;
}

function planBenefits(plan: Plan) {
  return [
    ...plan.benefits,
    plan.watchlistLimit === null ? "不限数量的观察清单" : `创建最多 ${plan.watchlistLimit} 项观察清单`,
    ...(plan.analystEnabled ? ["AI 分析师与历史分析"] : []),
  ];
}

export default function PricingPage() {
  const { reader, csrf, loading: readerLoading } = useReader();
  const [searchParams] = useSearchParams();
  const selectedBilling = searchParams.get("billing");
  const checkoutComplete = searchParams.get("checkout") === "complete";
  const [data, setData] = useState<MembershipData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkoutSyncTimedOut, setCheckoutSyncTimedOut] = useState(false);
  const paddle = useRef<Paddle | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/membership", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("会员方案暂时无法加载。");
        setData(await response.json() as MembershipData);
      })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "会员方案暂时无法加载。"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!checkoutComplete || !reader) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const refreshMembership = async () => {
      attempts += 1;
      try {
        const response = await fetch("/api/membership", { cache: "no-store" });
        if (response.ok) {
          const latest = await response.json() as MembershipData;
          setData(latest);
          if (latest.membership?.plan === "premium") return;
        }
      } catch { /* Keep the checkout state visible while webhook delivery catches up. */ }
      if (stopped) return;
      if (attempts >= 15) {
        setCheckoutSyncTimedOut(true);
        return;
      }
      timer = setTimeout(refreshMembership, 2_000);
    };
    setCheckoutSyncTimedOut(false);
    timer = setTimeout(refreshMembership, 1_500);
    return () => { stopped = true; clearTimeout(timer); };
  }, [checkoutComplete, reader?.id]);

  async function checkout(priceId: number) {
    if (!reader || !csrf || !data?.clientToken) return;
    setBusy(priceId);
    setError(null);
    try {
      const response = await fetch("/api/membership/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ priceId }),
      });
      const result = await response.json() as { transactionId?: string; detail?: string };
      if (!response.ok || !result.transactionId) throw new Error(result.detail ?? "暂时无法创建订阅订单。");
      if (!paddle.current) {
        paddle.current = await initializePaddle({
          token: data.clientToken,
          environment: data.environment,
          eventCallback: (event) => {
            if (event.name === CheckoutEventNames.CHECKOUT_COMPLETED) window.location.assign("/pricing?checkout=complete");
            if (event.name === CheckoutEventNames.CHECKOUT_CLOSED) setBusy(null);
          },
        }) ?? null;
      }
      if (!paddle.current) throw new Error("Paddle Checkout 尚未就绪，请稍后重试。");
      paddle.current.Checkout.open({ transactionId: result.transactionId, settings: { displayMode: "overlay", theme: "light", locale: "zh" } });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "订阅暂时不可用，请稍后重试。");
      setBusy(null);
    }
  }

  const membership = data?.membership;
  const premiumPrices = data?.prices ?? [];
  const billingOptions = ([
    ["month", "月付", "按月订阅"],
    ["year", "年付", "按年订阅"],
  ] as const).map(([interval, label, hint]) => ({
    interval,
    label,
    hint,
    price: premiumPrices.find((price) => price.billingInterval === interval) ?? null,
  }));
  return (
    <div className="mx-auto max-w-[var(--page-max-reading)] pb-12">
      <header className="border-b border-line pb-5 pt-4 lg:pt-1">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-4">订阅方案</p>
        <h1 className="mt-1 text-[25px] font-semibold text-ink">新闻免费，情报工作流可升级。</h1>
        <p className="mt-1.5 max-w-[720px] text-[13px] leading-6 text-ink-3">会员等级控制 AI 分析师和观察清单额度；公开精选内容始终可浏览。</p>
      </header>

      {(loading || readerLoading) && <p className="py-8 text-[13px] text-ink-3">正在加载会员方案…</p>}
      {error && <p role="alert" className="mt-4 rounded-control bg-hot-soft px-3 py-2.5 text-[12.5px] text-hot">{error}</p>}
      {!loading && !readerLoading && data && (
        <div className="mt-6 grid items-stretch gap-4 lg:grid-cols-3">
          <section className="flex flex-col rounded-card border border-line bg-surface p-5">
            <BadgeLabel>{data.plans.free.displayName}</BadgeLabel>
            <div className="mt-3 text-[26px] font-semibold text-ink">¥0 <span className="text-[12px] font-normal text-ink-4">/ 永久</span></div>
            <p className="mt-1 text-[12.5px] text-ink-3">{data.plans.free.description}</p>
            <ul className="mt-5 flex-1 space-y-2 text-[13px] text-ink-3">
              {planBenefits(data.plans.free).map((benefit) => <li key={benefit}>· {benefit}</li>)}
            </ul>
            <div className="mt-5"><span className="inline-flex rounded-control border border-line px-3 py-2 text-[12px] text-ink-3">{membership?.plan === "free" ? "当前方案" : "公开内容始终可浏览"}</span></div>
          </section>
          {billingOptions.map((option) => {
            const highlighted = selectedBilling === option.interval || (!selectedBilling && option.interval === "year");
            return (
              <section key={option.interval} className={`flex flex-col rounded-card border-2 bg-surface p-5 ${highlighted ? "border-ink" : "border-line"}`}>
                <div className="flex items-center justify-between gap-2">
                  <BadgeLabel>{`${data.plans.premium.displayName} · ${option.label}`}</BadgeLabel>
                  {option.interval === "year" && <span className="border border-line px-1.5 py-0.5 text-[9.5px] font-semibold text-accent">年度方案</span>}
                </div>
                <div className="mt-3 text-[25px] font-semibold text-ink">{option.price ? priceLabel(option.price) : "订阅金额待配置"}</div>
                <p className="mt-1 text-[12px] text-ink-3">{data.plans.premium.description} · {option.hint}</p>
                <ul className="mt-5 flex-1 space-y-2 text-[12.5px] text-ink-3">
                  {planBenefits(data.plans.premium).map((benefit) => <li key={benefit}>· {benefit}</li>)}
                </ul>
                <div className="mt-5">
                  {membership?.plan === "premium" ? (
                    <span className="block rounded-control bg-accent-soft px-3 py-2 text-center text-[12px] text-accent">当前高级会员{membership.expiresAt ? ` · 权益至 ${new Date(membership.expiresAt).toLocaleDateString("zh-CN")}` : membership.source === "manual" ? " · 后台手动授予" : ""}</span>
                  ) : checkoutComplete && reader ? (
                    <p role="status" className="rounded-control bg-bg-sunk px-3 py-2 text-center text-[11px] text-ink-3">{checkoutSyncTimedOut ? "权益仍在同步，请稍后刷新。" : "支付已完成，正在同步权益…"}</p>
                  ) : !reader ? (
                    <Link className={`${buttonClass("secondary")} w-full justify-center`} to="/sign-in?return=%2Fpricing">登录后订阅</Link>
                  ) : data.enabled && option.price ? (
                    <button type="button" disabled={busy !== null} onClick={() => checkout(option.price!.id)} className={`${buttonClass("primary")} w-full justify-center disabled:opacity-55`}>{busy === option.price.id ? "正在连接支付…" : `订阅${option.label}`}</button>
                  ) : (
                    <span className="block rounded-control bg-bg-sunk px-3 py-2 text-center text-[11px] text-ink-4">会员购买尚未开放</span>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {!loading && !readerLoading && !reader && <div className="mt-4 text-center text-[12px] text-ink-4">还没有账户？<Link to="/sign-up?return=%2Fpricing" className="ml-1 font-medium text-accent hover:underline">注册</Link></div>}
      {!loading && !readerLoading && data && <p className="mt-4 text-[11.5px] leading-relaxed text-ink-4">支付完成后，Paddle 会通过签名 webhook 同步订阅状态。退款、续费和取消状态以支付服务通知为准。</p>}
    </div>
  );
}

function BadgeLabel({ children }: { children: string }) {
  return <span className="inline-flex rounded-full bg-bg-sunk px-2.5 py-1 text-[11px] font-medium text-ink-3">{children}</span>;
}
