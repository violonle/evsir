import { z } from "zod";
import { sql } from "../db.ts";
import { membershipPlanCatalog, membershipPlanSettings, type MembershipPlanSettings, type ReaderPlan } from "../accounts/membership.ts";

const reasonSchema = z.string().trim().min(1).max(1000);
const planKeySchema = z.enum(["free", "premium"]);
const PlanPatch = z.object({
  displayName: z.string().trim().min(1).max(40),
  description: z.string().trim().max(240),
  benefits: z.array(z.string().trim().min(1).max(120)).max(8),
  watchlistLimit: z.number().int().min(0).max(100_000).nullable(),
  analystEnabled: z.boolean(),
  reason: reasonSchema,
}).strict();

function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const detail = result.error.issues.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`).join("; ");
  throw Object.assign(new Error(detail), { statusCode: 400 });
}

export function listMembershipPlans() {
  return membershipPlanCatalog();
}

export async function updateMembershipPlan(planInput: string, input: unknown, actor: string): Promise<MembershipPlanSettings | null> {
  const plan = planKeySchema.safeParse(planInput);
  if (!plan.success) return null;
  const value = parseInput(PlanPatch, input);
  const next = {
    displayName: value.displayName,
    description: value.description,
    benefits: value.benefits,
    watchlistLimit: value.watchlistLimit,
    analystEnabled: value.analystEnabled,
  };
  const updated = await sql.begin(async (tx) => {
    const [current] = await tx<Array<{ display_name: string; description: string; benefits: unknown; watchlist_limit: number | null; analyst_enabled: boolean }>>`
      SELECT display_name, description, benefits, watchlist_limit, analyst_enabled
      FROM membership_plan_settings WHERE plan = ${plan.data} FOR UPDATE`;
    if (!current) return false;
    const auditBefore = {
      plan: plan.data,
      displayName: current.display_name,
      description: current.description,
      benefits: current.benefits,
      watchlistLimit: current.watchlist_limit,
      analystEnabled: current.analyst_enabled,
    };
    const auditAfter = { plan: plan.data, ...next };
    await tx`UPDATE membership_plan_settings
      SET display_name = ${next.displayName}, description = ${next.description}, benefits = ${tx.json(next.benefits as never)},
        watchlist_limit = ${next.watchlistLimit}, analyst_enabled = ${next.analystEnabled}, updated_by = ${actor}, updated_at = now()
      WHERE plan = ${plan.data}`;
    await tx`INSERT INTO audit_log (actor, action, subject, reason, before, after)
      VALUES (${actor}, 'membership.plan.update', ${`membership-plan:${plan.data}`}, ${value.reason}, ${JSON.stringify(auditBefore)}::jsonb, ${JSON.stringify(auditAfter)}::jsonb)`;
    return true;
  });
  if (!updated) return null;
  return membershipPlanSettings(plan.data as ReaderPlan);
}
