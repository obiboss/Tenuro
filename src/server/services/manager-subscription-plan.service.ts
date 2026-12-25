import "server-only";
import { MANAGER_STARTER_PLAN } from "@/constants/manager-subscription";
import { AppError } from "@/server/errors/app-error";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export async function getManagerSubscriptionUnitCount(organizationId: string) {
  // Every unit row counts, including vacant/reserved/inactive units and units
  // beneath archived properties. Tenant turnover never changes plan usage.
  const { count, error } = await createSupabaseAdminClient()
    .from("manager_units")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId);
  if (error || count === null || !Number.isSafeInteger(count) || count < 0)
    throw new AppError(
      "MANAGER_UNIT_COUNT_UNAVAILABLE",
      "Unit usage could not be verified. Please try again before choosing Starter.",
      503,
    );
  return count;
}

export async function assertManagerStarterReady() {
  const { data, error } = await createSupabaseAdminClient().rpc(
    "manager_starter_plan_readiness",
  );
  if (error || data !== 1)
    throw new AppError(
      "MANAGER_STARTER_UNAVAILABLE",
      "Starter is not available yet. Please contact support or choose Premium.",
      503,
    );
}

export async function assertManagerStarterUnitCount(organizationId: string) {
  await assertManagerStarterReady();
  const count = await getManagerSubscriptionUnitCount(organizationId);
  if (count > MANAGER_STARTER_PLAN.unitLimit)
    throw new AppError(
      "MANAGER_STARTER_UNIT_LIMIT",
      "Starter covers up to 50 units. Choose Premium for this company.",
      409,
    );
  return count;
}
