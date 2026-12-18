"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { TenantActionState } from "@/actions/tenants.actions";
import type { PropertyApplicationDecisionActionState } from "@/actions/property-applications.state";
import { errorResult } from "@/server/errors/result";
import {
  acceptPropertyApplicationForCurrentLandlord,
  markAcceptedPropertyApplicationRejectedByTenant,
  rejectPropertyApplicationForCurrentLandlord,
  updatePropertyApplicationContactForCurrentLandlord,
  waitlistPropertyApplicationForCurrentLandlord,
} from "@/server/services/property-application-review.service";
import { updateTenantContactSchema } from "@/server/validators/tenant.schema";

const decisionSchema = z.object({
  applicationId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

const tenantRejectionSchema = z.object({
  applicationId: z.string().uuid(),
  reason: z
    .string()
    .trim()
    .min(3, "Enter why the tenant rejected this apartment.")
    .max(500),
});

const applicationContactSchema = updateTenantContactSchema.extend({
  applicationId: z.string().uuid(),
});

function parseDecisionForm(formData: FormData) {
  return decisionSchema.parse({
    applicationId: formData.get("applicationId"),
    reason: formData.get("reason") || undefined,
  });
}

function parseTenantRejectionForm(formData: FormData) {
  return tenantRejectionSchema.parse({
    applicationId: formData.get("applicationId"),
    reason: formData.get("reason"),
  });
}

export async function acceptPropertyApplicationAction(
  _previousState: PropertyApplicationDecisionActionState,
  formData: FormData,
): Promise<PropertyApplicationDecisionActionState> {
  try {
    const parsed = parseDecisionForm(formData);

    await acceptPropertyApplicationForCurrentLandlord(parsed.applicationId);

    revalidatePath("/applications");
    revalidatePath("/tenants");
    revalidatePath("/overview");

    return {
      ok: true,
      message:
        "Application accepted. The tenant has been added to your tenant pipeline.",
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

export async function updatePropertyApplicationContactAction(
  _previousState: TenantActionState,
  formData: FormData,
): Promise<TenantActionState> {
  try {
    const parsed = applicationContactSchema.parse({
      applicationId: formData.get("applicationId"),
      fullName: formData.get("fullName"),
      phoneNumber: formData.get("phoneNumber"),
    });

    const result = await updatePropertyApplicationContactForCurrentLandlord(
      parsed.applicationId,
      parsed,
    );

    revalidatePath("/applications");
    revalidatePath("/tenants");
    revalidatePath("/overview");

    if (result.convertedTenantId) {
      revalidatePath(`/tenants/${result.convertedTenantId}`);
    }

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

export async function rejectPropertyApplicationAction(
  _previousState: PropertyApplicationDecisionActionState,
  formData: FormData,
): Promise<PropertyApplicationDecisionActionState> {
  try {
    const parsed = parseDecisionForm(formData);

    await rejectPropertyApplicationForCurrentLandlord({
      applicationId: parsed.applicationId,
      reason: parsed.reason ?? "Rejected by landlord.",
    });

    revalidatePath("/applications");

    return {
      ok: true,
      message: "Application rejected.",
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

export async function waitlistPropertyApplicationAction(
  _previousState: PropertyApplicationDecisionActionState,
  formData: FormData,
): Promise<PropertyApplicationDecisionActionState> {
  try {
    const parsed = parseDecisionForm(formData);

    await waitlistPropertyApplicationForCurrentLandlord({
      applicationId: parsed.applicationId,
      reason: parsed.reason ?? "Waitlisted by landlord.",
    });

    revalidatePath("/applications");

    return {
      ok: true,
      message: "Application waitlisted.",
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

export async function markTenantRejectedApartmentAction(
  _previousState: PropertyApplicationDecisionActionState,
  formData: FormData,
): Promise<PropertyApplicationDecisionActionState> {
  try {
    const parsed = parseTenantRejectionForm(formData);

    await markAcceptedPropertyApplicationRejectedByTenant({
      applicationId: parsed.applicationId,
      reason: parsed.reason,
    });

    revalidatePath("/applications");
    revalidatePath("/tenants");
    revalidatePath("/overview");

    return {
      ok: true,
      message:
        "Tenant rejection recorded. The application is closed and the unit has been released if it was only reserved.",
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
