"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { errorResult, successResult } from "@/server/errors/result";
import {
  approveTenantSchema,
  createTenantShellSchema,
  rejectTenantSchema,
  updateTenantContactSchema,
  updateTenantSchema,
  waitlistTenantSchema,
} from "@/server/validators/tenant.schema";
import {
  deleteTenantUnderReviewForCurrentLandlord,
  approveTenantForCurrentLandlord,
  archiveTenantForCurrentLandlord,
  createTenantShellForCurrentLandlord,
  updateTenantForCurrentLandlord,
  waitlistTenantForCurrentLandlord,
} from "@/server/services/tenants.service";

export type TenantActionState = {
  ok: boolean;
  message: string;
  fieldErrors?: Record<string, string[]>;
};

export async function createTenantShellAction(
  _previousState: TenantActionState,
  formData: FormData,
): Promise<TenantActionState> {
  let createdTenantId: string | null = null;

  try {
    const parsed = createTenantShellSchema.parse({
      unitId: formData.get("unitId"),
      fullName: formData.get("fullName"),
      phoneNumber: formData.get("phoneNumber"),
      email: formData.get("email"),
      landlordNotes: formData.get("landlordNotes"),
    });

    const tenant = await createTenantShellForCurrentLandlord(parsed);
    createdTenantId = tenant.id;

    revalidatePath("/tenants");
    revalidatePath("/properties");
  } catch (error) {
    console.error("createTenantShellAction failed:", error);

    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }

  if (createdTenantId) {
    redirect(`/tenants/${createdTenantId}`);
  }

  return {
    ok: true,
    message: "Tenant saved.",
  };
}

export async function updateTenantAction(
  tenantId: string,
  _previousState: TenantActionState,
  formData: FormData,
): Promise<TenantActionState> {
  try {
    const parsed = updateTenantSchema.parse({
      fullName: formData.get("fullName"),
      phoneNumber: formData.get("phoneNumber"),
      email: formData.get("email"),
      homeAddress: formData.get("homeAddress"),
      occupation: formData.get("occupation"),
      employer: formData.get("employer"),
      landlordNotes: formData.get("landlordNotes"),
    });

    await updateTenantForCurrentLandlord(tenantId, parsed);

    revalidatePath("/tenants");
    revalidatePath(`/tenants/${tenantId}`);

    return successResult("Tenant profile saved.");
  } catch (error) {
    console.error("updateTenantAction failed:", error);

    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }
}

export async function updateTenantContactAction(
  tenantId: string,
  _previousState: TenantActionState,
  formData: FormData,
): Promise<TenantActionState> {
  try {
    const parsed = updateTenantContactSchema.parse({
      fullName: formData.get("fullName"),
      phoneNumber: formData.get("phoneNumber"),
    });

    await updateTenantForCurrentLandlord(tenantId, parsed);

    revalidatePath("/tenants");
    revalidatePath(`/tenants/${tenantId}`);
    revalidatePath("/overview");

    return successResult("Tenant contact details saved.");
  } catch (error) {
    console.error("updateTenantContactAction failed:", error);

    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }
}

export async function approveTenantAction(
  _previousState: TenantActionState,
  formData: FormData,
): Promise<TenantActionState> {
  let tenantId: string | null = null;

  try {
    const parsed = approveTenantSchema.parse({
      tenantId: formData.get("tenantId"),
    });

    tenantId = parsed.tenantId;

    await approveTenantForCurrentLandlord(parsed.tenantId);

    revalidatePath("/tenants");
    revalidatePath(`/tenants/${parsed.tenantId}`);
  } catch (error) {
    console.error("approveTenantAction failed:", error);

    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }

  if (tenantId) {
    redirect(`/tenants/${tenantId}?step=agreement-setup`);
  }

  return successResult("Tenant approved.");
}

export async function rejectTenantAction(
  _previousState: TenantActionState,
  formData: FormData,
): Promise<TenantActionState> {
  try {
    rejectTenantSchema.parse({
      tenantId: formData.get("tenantId"),
      reason: formData.get("reason"),
    });
  } catch (error) {
    const result = errorResult(error);
    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }
  return deleteTenantAction(_previousState, formData);
}

export async function deleteTenantAction(
  _previousState: TenantActionState,
  formData: FormData,
): Promise<TenantActionState> {
  try {
    const parsed = approveTenantSchema.parse({
      tenantId: formData.get("tenantId"),
    });
    await deleteTenantUnderReviewForCurrentLandlord(parsed.tenantId);
    revalidatePath("/tenants");
    revalidatePath("/overview");
    revalidatePath("/properties");
    revalidatePath("/existing-tenant-claims");
    revalidatePath("/tenants/new");
    revalidatePath("/tenants/existing/new");
  } catch (error) {
    const result = errorResult(error);
    return { ok: false, message: result.message };
  }
  redirect("/tenants");
}

export async function waitlistTenantAction(
  _previousState: TenantActionState,
  formData: FormData,
): Promise<TenantActionState> {
  try {
    const parsed = waitlistTenantSchema.parse({
      tenantId: formData.get("tenantId"),
      reason: formData.get("reason"),
    });

    await waitlistTenantForCurrentLandlord(parsed.tenantId, {
      tenantId: parsed.tenantId,
      reason: parsed.reason,
    });

    revalidatePath("/tenants");
    revalidatePath(`/tenants/${parsed.tenantId}`);

    return successResult("Tenant waitlisted.");
  } catch (error) {
    console.error("waitlistTenantAction failed:", error);

    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }
}

export async function archiveTenantAction(tenantId: string) {
  await archiveTenantForCurrentLandlord(tenantId);

  revalidatePath("/tenants");
  redirect("/tenants");
}
