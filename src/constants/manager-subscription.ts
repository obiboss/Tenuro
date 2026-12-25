export const MANAGER_STARTER_PLAN = {
  label: "Starter",
  amountNaira: 20_000,
  amountKobo: 2_000_000,
  unitLimit: 50,
} as const;

export type ManagerPlanTier = "starter" | "premium";

// Unmarked subscriptions retain their existing, uncapped terms.
export function managerSubscriptionTier(
  metadata: unknown,
): ManagerPlanTier | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const record = metadata as Record<string, unknown>;
  return record.manager_plan_version === 1 &&
    (record.manager_plan_tier === "starter" ||
      record.manager_plan_tier === "premium")
    ? record.manager_plan_tier
    : null;
}
