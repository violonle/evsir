import { apiGet } from "./api.server";

export interface MembershipPlan {
  displayName: string;
  description: string;
  benefits: string[];
  watchlistLimit: number | null;
  analystEnabled: boolean;
}

export interface MembershipPrice {
  id: number;
  plan: "premium";
  billingInterval: "month" | "year";
  amountMinor: number;
  currency: string;
}

export interface PremiumAccess {
  allowed: boolean;
  enabled: boolean;
  plans: Record<"free" | "premium", MembershipPlan>;
  prices: MembershipPrice[];
  membership: { plan: "free" | "premium"; source: "free" | "manual" | "paddle"; expiresAt: string | null } | null;
}

interface MembershipResponse extends Omit<PremiumAccess, "allowed"> {
  environment: "sandbox" | "production";
  clientToken: string | null;
  membership: PremiumAccess["membership"];
}

export async function loadPremiumAccess(request: Request): Promise<PremiumAccess> {
  const data = await apiGet<MembershipResponse>("/api/membership", {
    signal: request.signal,
    headers: { cookie: request.headers.get("cookie") ?? "" },
  });
  return {
    allowed: data.membership?.plan === "premium",
    enabled: data.enabled,
    plans: data.plans,
    prices: data.prices,
    membership: data.membership,
  };
}
