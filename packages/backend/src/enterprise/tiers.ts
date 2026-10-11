import { readerPlan, type ReaderPlan } from "../accounts/membership.ts";
import { memberOrganizations } from "./orgs.ts";

const PLAN_RANK: Record<ReaderPlan, number> = { free: 0, premium: 1, diamond: 2 };

export function planAtLeast(plan: ReaderPlan, min: ReaderPlan): boolean {
  return PLAN_RANK[plan] >= PLAN_RANK[min];
}

/**
 * C端：用户的最终数据权限 = max(个人会员等级, 企业授予等级)
 * @deprecated B端独立账号体系请用 effectiveEnterprisePlan
 */
export async function effectivePlan(readerId: number): Promise<ReaderPlan> {
  const personal = await readerPlan(readerId);
  const orgs = await memberOrganizations(readerId);
  let best: ReaderPlan = personal;
  for (const m of orgs) {
    if (PLAN_RANK[m.dataTier] > PLAN_RANK[best]) best = m.dataTier;
  }
  return best;
}

/**
 * B端独立账号：最终数据权限 = max(个人 plan, 企业授予 data_tier)
 * 企业成员的数据权限由企业管理员设置（默认 premium）。
 */
export async function effectiveEnterprisePlan(userId: number, personal: ReaderPlan): Promise<ReaderPlan> {
  const orgs = await memberOrganizations(userId);
  let best: ReaderPlan = personal;
  for (const m of orgs) {
    if (PLAN_RANK[m.dataTier] > PLAN_RANK[best]) best = m.dataTier;
  }
  return best;
}

/** 是否可用 API / 数据导出 / MCP（钻石及以上） */
export async function canUseDataApi(readerId: number): Promise<boolean> {
  return planAtLeast(await effectivePlan(readerId), "diamond");
}
