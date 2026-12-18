import type { SupabaseClient } from "@supabase/supabase-js";
import { getOpenExistingTenantClaimUnitIds } from "./existing-tenant-claims.repository";

export async function getUnavailableUnitIds(
  supabase: SupabaseClient,
  landlordId: string,
) {
  const [tenancies, tenants, claims] = await Promise.all([
    supabase
      .from("tenancies")
      .select("unit_id")
      .eq("landlord_id", landlordId)
      .eq("tenancy_status", "active")
      .is("deleted_at", null)
      .is("archived_at", null),
    supabase
      .from("tenants")
      .select("unit_id")
      .eq("landlord_id", landlordId)
      .in("onboarding_status", [
        "invited",
        "documents_submitted",
        "profile_complete",
        "submitted_for_landlord_review",
        "waitlisted",
      ])
      .is("deleted_at", null),
    getOpenExistingTenantClaimUnitIds(supabase, { landlordId }),
  ]);
  if (tenancies.error) throw tenancies.error;
  if (tenants.error) throw tenants.error;
  return new Set([
    ...tenancies.data.map((row) => String(row.unit_id)),
    ...tenants.data.map((row) => String(row.unit_id)),
    ...claims,
  ]);
}
