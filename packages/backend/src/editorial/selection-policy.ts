import { SELECTION } from "@evsir/industry/selection";
import { sql } from "../db.ts";

const SETTING_KEY = "editorial_selection_policy";

export interface EditorialSelectionPolicy {
  autoPublishScore: number;
  autoFeatureScore: number;
  reviewFloor: number;
  understandFloor: number;
  weights: typeof SELECTION.weights;
}

export const DEFAULT_SELECTION_POLICY: EditorialSelectionPolicy = SELECTION;

function scoreValue(value: unknown, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100) {
    throw new Error("selection thresholds must be integers from 0 to 100");
  }
  return value;
}

export async function getEditorialSelectionPolicy(): Promise<EditorialSelectionPolicy> {
  const [row] = await sql<{ value: Record<string, unknown> }[]>`
    SELECT value FROM settings WHERE key = ${SETTING_KEY}`;
  const value = row?.value ?? {};
  return {
    ...DEFAULT_SELECTION_POLICY,
    autoPublishScore: scoreValue(value.autoPublishScore, SELECTION.autoPublishScore),
    autoFeatureScore: scoreValue(value.autoFeatureScore, SELECTION.autoFeatureScore),
  };
}

export function validateEditorialSelectionPolicy(input: { autoPublishScore: unknown; autoFeatureScore: unknown }) {
  return {
    autoPublishScore: scoreValue(input.autoPublishScore, SELECTION.autoPublishScore),
    autoFeatureScore: scoreValue(input.autoFeatureScore, SELECTION.autoFeatureScore),
  };
}

export { SETTING_KEY as EDITORIAL_SELECTION_SETTING_KEY };
