import "server-only";

import { createHmac } from "node:crypto";
import { normalisePhoneNumber } from "@/lib/phone";
import {
  createDemoRequestOnce,
  getDemoRequestById,
  listDemoRequests,
  updateDemoRequestNotification,
  updateDemoRequestStatus,
} from "@/server/repositories/demo-requests.repository";
import { AppError } from "@/server/errors/app-error";
import { requirePlatformAdmin } from "@/server/services/platform-admin.service";
import { sendDemoRequestNotification } from "@/server/services/demo-request-email.service";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import type {
  DemoRequestStatus,
  SubmitDemoRequestInput,
  SaveDemoAppointmentInput,
} from "@/server/validators/demo-request.schema";

import { submitDemoRequestSchema, saveDemoAppointmentSchema } from "@/server/validators/demo-request.schema";
import { readDemoAppointment } from "@/lib/demo-appointment";

type DemoRequestFingerprintInput = {
  forwardedFor: string | null;
  realIp: string | null;
  userAgent: string | null;
};

function getFingerprintSecret() {
  const secret =
    process.env.DEMO_REQUEST_FINGERPRINT_SECRET ??
    process.env.TENURO_SESSION_SECRET ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!secret || secret.length < 32) {
    throw new AppError(
      "DEMO_REQUEST_CONFIGURATION_MISSING",
      "Demo requests are temporarily unavailable. Please WhatsApp BOPA on 0802 512 7875.",
      503,
    );
  }

  return secret;
}

export function buildDemoRequestFingerprint(
  input: DemoRequestFingerprintInput,
) {
  const forwardedIp = input.forwardedFor?.split(",")[0]?.trim();
  const clientIp = forwardedIp || input.realIp?.trim() || "unknown";
  const userAgent = input.userAgent?.trim() || "unknown";

  return createHmac("sha256", getFingerprintSecret())
    .update(`${clientIp}\n${userAgent}`)
    .digest("hex");
}

function getLagosDateString(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = new Map(parts.map((part) => [part.type, part.value]));

  return `${values.get("year")}-${values.get("month")}-${values.get("day")}`;
}

function assertPreferredDateIsAvailable(preferredDate: string) {
  const parsedDate = new Date(`${preferredDate}T12:00:00+01:00`);

  if (
    Number.isNaN(parsedDate.getTime()) ||
    getLagosDateString(parsedDate) !== preferredDate
  ) {
    throw new AppError("INVALID_DEMO_DATE", "Choose a valid demo date.", 400);
  }

  const now = new Date();
  const today = getLagosDateString(now);

  if (preferredDate < today) {
    throw new AppError(
      "DEMO_DATE_IN_PAST",
      "Choose today or a future date for your demo.",
      400,
    );
  }

  const latestDate = new Date(now);
  latestDate.setUTCDate(latestDate.getUTCDate() + 365);

  if (preferredDate > getLagosDateString(latestDate)) {
    throw new AppError(
      "DEMO_DATE_TOO_FAR_AHEAD",
      "Choose a demo date within the next 12 months.",
      400,
    );
  }
}

function normaliseDemoPhoneNumber(phoneNumber: string) {
  try {
    return normalisePhoneNumber(phoneNumber).e164;
  } catch {
    throw new AppError(
      "INVALID_DEMO_PHONE",
      "Enter a valid Nigerian phone number.",
      400,
    );
  }
}

async function recordNotificationOutcome(params: {
  requestId: string;
  result: Awaited<ReturnType<typeof sendDemoRequestNotification>>;
}) {
  const supabase = createSupabaseAdminClient();

  try {
    if (params.result.status === "sent") {
      await updateDemoRequestNotification(supabase, {
        requestId: params.requestId,
        status: "sent",
        providerId: params.result.providerId,
      });
      return;
    }

    if (params.result.status === "failed") {
      await updateDemoRequestNotification(supabase, {
        requestId: params.requestId,
        status: "failed",
        errorMessage: params.result.errorMessage,
      });
      return;
    }

    await updateDemoRequestNotification(supabase, {
      requestId: params.requestId,
      status: "not_configured",
    });
  } catch {
    console.error("Demo notification outcome could not be recorded.");
  }
}

export async function submitPublicDemoRequest(params: {
  input: SubmitDemoRequestInput;
  fingerprintHash: string;
}) {
  params = {...params, input: submitDemoRequestSchema.parse(params.input)};
  if (params.input.website) {
    return {
      requestId: undefined,
      duplicate: false,
      ignored: true,
    };
  }

  assertPreferredDateIsAvailable(params.input.preferredDate);

  const supabase = createSupabaseAdminClient();
  const workEmail = params.input.workEmail.toLowerCase();
  const phoneNumber = normaliseDemoPhoneNumber(params.input.phoneNumber);
  const {request, duplicate} = await createDemoRequestOnce(supabase, {
    requestId: params.input.requestToken,
    workspaceType: params.input.workspaceType,
    fullName: params.input.fullName, companyName: params.input.companyName,
    workEmail, phoneNumber, preferredDate: params.input.preferredDate,
    preferredTimeWindow: params.input.preferredTimeWindow,
    message: params.input.message ?? null,
    sourcePath: `/contact?workspace=${params.input.workspaceType}`,
    requestFingerprintHash: params.fingerprintHash,
    metadata: {intake_version: 1, submitted_from: `${params.input.workspaceType}_landing_page`,
      meeting_preference: {mode: params.input.meetingMode, city_area: params.input.cityArea ?? null}},
  });
  if (duplicate) return {requestId: request.id, duplicate: true, ignored: false};

  // The request is already saved. Notification failure must not invite another submission.
  const notificationResult = await sendDemoRequestNotification(request).catch(() => ({status: "failed" as const, errorMessage: "Notification delivery failed."}));
  await recordNotificationOutcome({
    requestId: request.id,
    result: notificationResult,
  });

  return {
    requestId: request.id,
    duplicate: false,
    ignored: false,
  };
}

export async function getPlatformAdminDemoRequests(params?: {
  limit?: number;
}) {
  await requirePlatformAdmin();

  const supabase = createSupabaseAdminClient();
  const requests = await listDemoRequests(supabase, {
    limit: params?.limit ?? 100,
  });
  const active = requests.filter(
    (request) =>
      request.status === "pending" ||
      request.status === "contacted" ||
      request.status === "scheduled",
  ).length;

  return {
    requests,
    totals: {
      pending: requests.filter((request) => request.status === "pending")
        .length,
      scheduled: requests.filter((request) => request.status === "scheduled")
        .length,
      completed: requests.filter((request) => request.status === "completed")
        .length,
      active,
      all: requests.length,
    },
  };
}

export async function changePlatformAdminDemoRequestStatus(params: {
  requestId: string;
  status: DemoRequestStatus;
}) {
  await requirePlatformAdmin();

  const supabase = createSupabaseAdminClient();

  if (params.status === "scheduled") {
    const request = await getDemoRequestById(supabase, params.requestId);
    if (!readDemoAppointment(request.metadata)) throw new AppError("DEMO_APPOINTMENT_REQUIRED", "Save the agreed time, representative and meeting details first.", 400);
  }
  return updateDemoRequestStatus(supabase, params);
}

export async function savePlatformAdminDemoAppointment(input: SaveDemoAppointmentInput) {
  await requirePlatformAdmin();
  const parsed = saveDemoAppointmentSchema.parse(input);
  assertPreferredDateIsAvailable(parsed.date);
  const startsAt = new Date(`${parsed.date}T${parsed.time}:00+01:00`);
  if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= Date.now())
    throw new AppError("INVALID_DEMO_APPOINTMENT", "Choose a future appointment time in WAT.", 400);
  const supabase = createSupabaseAdminClient();
  const request = await getDemoRequestById(supabase, parsed.requestId);
  const appointment = {startsAt: startsAt.toISOString(), representative: parsed.representative,
    mode: parsed.meetingMode, meetingLink: parsed.meetingMode === "online" ? parsed.meetingLink : null,
    location: parsed.meetingMode === "office_visit" ? parsed.location : null,
    confirmed_with_requester: true, updated_at: new Date().toISOString()};
  const previousMetadata = request.metadata && typeof request.metadata === "object" && !Array.isArray(request.metadata)
    ? request.metadata : {legacy_metadata: request.metadata};
  return updateDemoRequestStatus(supabase, {requestId: parsed.requestId, status: "scheduled",
    metadata: {...previousMetadata, appointment}});
}
