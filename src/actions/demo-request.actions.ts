"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type {
  DemoRequestActionState,
  PlatformAdminDemoRequestActionState,
} from "@/actions/demo-request.state";
import { errorResult } from "@/server/errors/result";
import {
  getActivityErrorDetails,
  recordActivityEventSafely,
} from "@/server/services/activity.service";
import {
  buildDemoRequestFingerprint,
  changePlatformAdminDemoRequestStatus,
  savePlatformAdminDemoAppointment,
  submitPublicDemoRequest,
} from "@/server/services/demo-request.service";
import {
  submitDemoRequestSchema,
  updateDemoRequestStatusSchema,
  saveDemoAppointmentSchema,
} from "@/server/validators/demo-request.schema";

function readFormText(formData: FormData, name: string) {
  const value = formData.get(name);

  return typeof value === "string" ? value : "";
}

export async function submitDemoRequestAction(
  _previousState: DemoRequestActionState,
  formData: FormData,
): Promise<DemoRequestActionState> {
  try {
    const parsed = submitDemoRequestSchema.parse({
      requestToken: readFormText(formData, "requestToken"),
      meetingMode: readFormText(formData, "meetingMode"),
      cityArea: readFormText(formData, "cityArea"),
      workspaceType: readFormText(formData, "workspaceType"),
      fullName: readFormText(formData, "fullName"),
      companyName: readFormText(formData, "companyName"),
      workEmail: readFormText(formData, "workEmail"),
      phoneNumber: readFormText(formData, "phoneNumber"),
      preferredDate: readFormText(formData, "preferredDate"),
      preferredTimeWindow: readFormText(formData, "preferredTimeWindow"),
      message: readFormText(formData, "message"),
      website: readFormText(formData, "website"),
    });
    const requestHeaders = await headers();
    const fingerprintHash = buildDemoRequestFingerprint({
      forwardedFor: requestHeaders.get("x-forwarded-for"),
      realIp: requestHeaders.get("x-real-ip"),
      userAgent: requestHeaders.get("user-agent"),
    });
    const result = await submitPublicDemoRequest({
      input: parsed,
      fingerprintHash,
    });

    if (result.ignored || !result.requestId)
      return {ok: false, message: "Your request could not be submitted. Please try again."};
    return {
      ok: true,
      message: "Demo request received. We’ll confirm your time and how we’ll meet.",
      requestId: result.requestId,
      workspaceType: parsed.workspaceType,
      duplicate: result.duplicate,
    };
  } catch (error) {
    const details = getActivityErrorDetails(error);
    const workspaceType = readFormText(formData, "workspaceType");

    await recordActivityEventSafely({
      module: "demo",
      eventName: "demo.request.failed",
      eventCategory: "onboarding",
      outcome: "failed",
      actorRole: "visitor",
      description: "A public demo request could not be completed.",
      metadata: {
        workspace_type:
          workspaceType === "manager" || workspaceType === "developer"
            ? workspaceType
            : "unknown",
        error_code: details.code,
      },
    });

    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
      fieldErrors: "fieldErrors" in result ? result.fieldErrors : undefined,
    };
  }
}

export async function updateDemoRequestStatusAction(
  _previousState: PlatformAdminDemoRequestActionState,
  formData: FormData,
): Promise<PlatformAdminDemoRequestActionState> {
  try {
    const parsed = updateDemoRequestStatusSchema.parse({
      requestId: readFormText(formData, "requestId"),
      status: readFormText(formData, "status"),
    });

    const saved = await changePlatformAdminDemoRequestStatus(parsed);

    revalidatePath("/admin");
    revalidatePath("/admin/demo-requests");

    return {
      ok: true,
      message: "Demo request updated.",
      updatedAt: saved.updated_at,
    };
  } catch (error) {
    const result = errorResult(error);

    return {
      ok: false,
      message: result.message,
    };
  }
}

export async function saveDemoAppointmentAction(
  _previousState: PlatformAdminDemoRequestActionState,
  formData: FormData,
): Promise<PlatformAdminDemoRequestActionState> {
  try {
    const parsed = saveDemoAppointmentSchema.parse(Object.fromEntries(
      ["requestId", "date", "time", "representative", "meetingMode", "meetingLink", "location", "confirmed"].map(name => [name, readFormText(formData, name)]),
    ));
    const saved = await savePlatformAdminDemoAppointment(parsed);
    revalidatePath("/admin");
    revalidatePath("/admin/demo-requests");
    return {ok: true, message: "Appointment saved. No message was sent automatically.", updatedAt: saved.updated_at};
  } catch (error) {
    const result = errorResult(error);
    return {ok: false, message: result.message};
  }
}
