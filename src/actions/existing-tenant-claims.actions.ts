"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ExistingTenantClaimActionState } from "@/actions/existing-tenant-claims.state";
import { errorResult } from "@/server/errors/result";
import {
  approveExistingTenantClaimForCurrentLandlord,
  createExistingTenantClaimForCurrentLandlord,
  createManualExistingTenantForCurrentLandlord,
  deleteExistingTenantClaimForCurrentLandlord,
  submitExistingTenantClaimByToken,
  updateExistingTenantClaimArrearsForCurrentLandlord,
  updateExistingTenantClaimContactForCurrentLandlord,
} from "@/server/services/existing-tenant-claims.service";
import {
  approveExistingTenantClaimSchema,
  createExistingTenantClaimSchema,
  createManualExistingTenantSchema,
  rejectExistingTenantClaimSchema,
  submitExistingTenantClaimSchema,
  updateExistingTenantClaimArrearsSchema,
  updateExistingTenantClaimContactSchema,
} from "@/server/validators/existing-tenant-claim.schema";

function parseRentCyclesJson(formData: FormData) {
  const raw = formData.get("rentCyclesJson");

  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new Error("Rent history data is missing.");
  }

  return JSON.parse(raw) as unknown;
}

export async function createManualExistingTenantAction(
  _previousState: ExistingTenantClaimActionState,
  formData: FormData,
): Promise<ExistingTenantClaimActionState> {
  try {
    const parsed = createManualExistingTenantSchema.parse({
      unitId: formData.get("unitId"),
      fullName: formData.get("fullName"),
      phoneNumber: formData.get("phoneNumber"),
      occupation: formData.get("occupation"),
      tenancyStartDate: formData.get("tenancyStartDate"),
      paymentFrequency: formData.get("paymentFrequency") || undefined,
      lastPaymentAmount: formData.get("lastPaymentAmount"),
      lastPaymentDate: formData.get("lastPaymentDate"),
    });

    const result = await createManualExistingTenantForCurrentLandlord(parsed);

    revalidatePath("/tenants");
    revalidatePath("/tenants/existing/new");
    revalidatePath("/existing-tenant-claims");
    revalidatePath("/overview");

    return {
      ok: true,
      message: "Tenant details saved. Check the rent history to continue.",
      claimId: result.claim.id,
    };
  } catch (error) {
    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }
}

export async function createExistingTenantClaimAction(
  _previousState: ExistingTenantClaimActionState,
  formData: FormData,
): Promise<ExistingTenantClaimActionState> {
  try {
    const parsed = createExistingTenantClaimSchema.parse({
      unitId: formData.get("unitId"),
      fullName: formData.get("fullName"),
      phoneNumber: formData.get("phoneNumber"),
      email: formData.get("email"),
      note: formData.get("note"),
    });

    const result = await createExistingTenantClaimForCurrentLandlord(parsed);

    revalidatePath("/tenants");
    revalidatePath("/tenants/existing/new");
    revalidatePath("/existing-tenant-claims");

    return {
      ok: true,
      message: "Opening WhatsApp with the existing tenant link.",
      claimId: result.claim.id,
      claimUrl: result.claimUrl,
      whatsappMessage: result.whatsappMessage,
      tenantWhatsappNumber: result.tenantWhatsappNumber,
      expiresAt: result.expiresAt,
    };
  } catch (error) {
    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }
}

export async function submitExistingTenantClaimAction(
  _previousState: ExistingTenantClaimActionState,
  formData: FormData,
): Promise<ExistingTenantClaimActionState> {
  try {
    const parsed = submitExistingTenantClaimSchema.parse({
      token: formData.get("token"),
      fullName: formData.get("fullName"),
      phoneNumber: formData.get("phoneNumber"),
      email: formData.get("email"),
      occupation: formData.get("occupation"),
      idType: formData.get("idType"),
      idNumber: formData.get("idNumber"),
      moveInDate: formData.get("moveInDate"),
      statedRentDueDate: formData.get("statedRentDueDate") || undefined,
      claimedRentAmount: formData.get("claimedRentAmount") || undefined,
      paymentFrequency: formData.get("paymentFrequency") || undefined,
      tenantNotes: formData.get("tenantNotes"),
    });

    await submitExistingTenantClaimByToken(parsed);

    revalidatePath(`/claim/${parsed.token}`);
    revalidatePath("/existing-tenant-claims");
    revalidatePath("/tenants");
    revalidatePath("/notifications");

    return {
      ok: true,
      message:
        "Your details have been submitted. Your landlord will review and confirm your tenancy shortly.",
    };
  } catch (error) {
    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }
}

export async function updateExistingTenantClaimArrearsAction(
  _previousState: ExistingTenantClaimActionState,
  formData: FormData,
): Promise<ExistingTenantClaimActionState> {
  try {
    const parsed = updateExistingTenantClaimArrearsSchema.parse({
      claimId: formData.get("claimId"),
      cycles: parseRentCyclesJson(formData),
    });

    await updateExistingTenantClaimArrearsForCurrentLandlord(parsed);

    revalidatePath("/existing-tenant-claims");
    revalidatePath(`/existing-tenant-claims/${parsed.claimId}`);

    return {
      ok: true,
      message: "Rent history saved.",
    };
  } catch (error) {
    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }
}

export async function updateExistingTenantClaimContactAction(
  _previousState: ExistingTenantClaimActionState,
  formData: FormData,
): Promise<ExistingTenantClaimActionState> {
  try {
    const parsed = updateExistingTenantClaimContactSchema.parse({
      claimId: formData.get("claimId"),
      fullName: formData.get("fullName"),
      phoneNumber: formData.get("phoneNumber"),
    });

    await updateExistingTenantClaimContactForCurrentLandlord(parsed);

    revalidatePath("/existing-tenant-claims");
    revalidatePath(`/existing-tenant-claims/${parsed.claimId}`);
    revalidatePath("/overview");

    return {
      ok: true,
      message: "Tenant contact details saved.",
    };
  } catch (error) {
    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }
}

export async function approveExistingTenantClaimAction(
  _previousState: ExistingTenantClaimActionState,
  formData: FormData,
): Promise<ExistingTenantClaimActionState> {
  try {
    const parsed = approveExistingTenantClaimSchema.parse({
      claimId: formData.get("claimId"),
      confirmedMoveInDate: formData.get("confirmedMoveInDate"),
      openingBalance: formData.get("openingBalance"),
      reviewNotes: formData.get("reviewNotes"),
    });

    const result = await approveExistingTenantClaimForCurrentLandlord(parsed);

    revalidatePath("/existing-tenant-claims");
    revalidatePath(`/existing-tenant-claims/${parsed.claimId}`);
    revalidatePath(`/tenants/${result.tenantId}`);
    revalidatePath("/tenants");
    revalidatePath("/tenants/existing/new");
    revalidatePath("/tenancies");
    revalidatePath("/renewals");
    revalidatePath("/notifications");
    revalidatePath("/overview");

    return {
      ok: true,
      message: `${result.tenantName}'s tenancy has been created.`,
      tenantId: result.tenantId,
      tenancyId: result.tenancyId,
      tenantName: result.tenantName,
    };
  } catch (error) {
    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }
}

export async function deleteExistingTenantClaimAction(
  _previousState: ExistingTenantClaimActionState,
  formData: FormData,
): Promise<ExistingTenantClaimActionState> {
  try {
    const parsed = rejectExistingTenantClaimSchema.parse({
      claimId: formData.get("claimId"),
      reason: "Deleted by landlord",
    });
    await deleteExistingTenantClaimForCurrentLandlord(parsed.claimId);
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

export async function rejectExistingTenantClaimAction(
  _previousState: ExistingTenantClaimActionState,
  formData: FormData,
): Promise<ExistingTenantClaimActionState> {
  try {
    rejectExistingTenantClaimSchema.parse({
      claimId: formData.get("claimId"),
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
  return deleteExistingTenantClaimAction(_previousState, formData);
}
