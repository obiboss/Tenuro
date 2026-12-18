import "server-only";

import {
  AUDIT_ACTOR_ROLES,
  AUDIT_ENTITY_TYPES,
  AUDIT_EVENT_TYPES,
} from "@/server/constants/audit-events";
import { getAppBaseUrl } from "@/server/constants/routes";
import { AppError } from "@/server/errors/app-error";
import {
  getActiveGuarantorForTenant,
  replaceTenantGuarantor,
} from "@/server/repositories/guarantors.repository";
import { getActivePropertyRulesForOnboarding } from "@/server/repositories/property-rules.repository";
import {
  acceptTenancyAgreement,
  createTenancyAgreementDraft,
  finalizeTenancyAgreement,
  getTenancyAgreementByAcceptanceTokenHash,
  getTenancyAgreementById,
  getTenancyAgreementByTenancyId,
  refreshAgreementAcceptanceToken,
  updateTenancyAgreementDraft,
  type TenancyAgreementDocumentRow,
} from "@/server/repositories/tenancy-agreements.repository";
import {
  getTenancyById,
  isTenancyInAgreementSetup,
} from "@/server/repositories/tenancies.repository";
import {
  writeAuditLog,
  writeSystemAuditLog,
} from "@/server/services/audit-log.service";
import { initializeFirstRentPaymentAfterAgreementAcceptance } from "@/server/services/gateway-payment.service";
import { createSignedTenancyAgreementPdfUrl } from "@/server/services/storage.service";
import { generateAndStoreTenancyAgreementPdf } from "@/server/services/tenancy-agreement-pdf.service";
import { activateTenancyAfterAgreementAcceptance } from "@/server/services/tenancies.service";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { sha256Hex } from "@/server/utils/crypto";
import { normalisePhoneNumber } from "@/server/utils/phone";
import {
  consumeLandlordDocumentCredit,
  releaseLandlordDocumentCredit,
} from "@/server/services/landlord-document-credits.service";
import { queueLandlordInAppNotification } from "@/server/services/notification-queue.service";
import {
  generateSecureToken,
  getExpiryDateFromNow,
} from "@/server/utils/tokens";
import type {
  AcceptTenancyAgreementInput,
  FinalizeTenancyAgreementInput,
  GenerateTenancyAgreementInput,
  GenerateTenancyAgreementPdfInput,
  RefreshTenancyAgreementAcceptanceLinkInput,
  SaveTenancyAgreementDraftInput,
  SubmitAgreementGuarantorInput,
} from "@/server/validators/tenancy-agreement.schema";
import { requireLandlordPlatformOperator } from "./auth.service";
import {
  buildAgreementFromTemplate,
  resolveAgreementTemplateBody,
} from "./agreement-templates.service";

function getSnapshotTextValue(
  snapshot: Record<string, unknown>,
  key: string,
  fallback: string,
) {
  const value = snapshot[key];

  return typeof value === "string" && value.trim() ? value : fallback;
}

function getRuleCodeFromMetadata(metadata: Record<string, unknown>) {
  const value = metadata.rule_code;

  return typeof value === "string" ? value : null;
}

async function getAgreementPropertyRules(params: {
  propertyId: string | null;
  unitId: string | null;
}) {
  if (!params.propertyId) {
    return [];
  }

  const supabase = createSupabaseAdminClient();

  return getActivePropertyRulesForOnboarding(supabase, {
    propertyId: params.propertyId,
    unitId: params.unitId,
  });
}

async function isGuarantorRequiredForAgreement(params: {
  propertyId: string | null;
  unitId: string | null;
}) {
  const rules = await getAgreementPropertyRules(params);

  return rules.some(
    (rule) => getRuleCodeFromMetadata(rule.metadata) === "guarantor_required",
  );
}

async function hasCompletedGuarantorDetails(tenantId: string) {
  const supabase = createSupabaseAdminClient();
  const guarantor = await getActiveGuarantorForTenant(supabase, tenantId);

  return Boolean(guarantor);
}

function buildAgreementWhatsAppMessage(params: {
  tenantName: string;
  landlordName: string;
  propertyName: string;
  unitName: string;
  acceptanceUrl: string;
}) {
  return [
    `Hello ${params.tenantName},`,
    "",
    `${params.landlordName} has prepared your tenancy agreement for ${params.unitName} at ${params.propertyName}.`,
    "",
    "Please open this secure link to review and accept the agreement:",
    params.acceptanceUrl,
    "",
    "After acceptance, your rent payment link can be sent to you.",
  ].join("\n");
}

function buildAgreementDeliveryDetails(params: {
  landlordName: string;
  agreement: TenancyAgreementDocumentRow;
  acceptanceUrl: string;
}) {
  const tenantName = getSnapshotTextValue(
    params.agreement.tenant_snapshot,
    "fullName",
    "Tenant",
  );

  const tenantPhoneNumber = getSnapshotTextValue(
    params.agreement.tenant_snapshot,
    "phoneNumber",
    "",
  );

  const propertyName = getSnapshotTextValue(
    params.agreement.property_snapshot,
    "propertyName",
    "your apartment",
  );

  const unitName = getSnapshotTextValue(
    params.agreement.property_snapshot,
    "unitIdentifier",
    "your unit",
  );

  const tenantPhone = normalisePhoneNumber(tenantPhoneNumber);

  return {
    tenantWhatsappNumber: tenantPhone.national,
    whatsappMessage: buildAgreementWhatsAppMessage({
      tenantName,
      landlordName: params.landlordName,
      propertyName,
      unitName,
      acceptanceUrl: params.acceptanceUrl,
    }),
  };
}

function buildAgreementUrl(token: string) {
  return `${getAppBaseUrl()}/t/agreement/${token}`;
}

function createAcceptanceToken() {
  const rawToken = generateSecureToken();

  return {
    rawToken,
    tokenHash: sha256Hex(rawToken),
    expiresAt: getExpiryDateFromNow(168),
    acceptanceUrl: buildAgreementUrl(rawToken),
  };
}

function buildSnapshots(params: {
  landlord: {
    id: string;
    fullName: string;
    phoneNumber: string | null;
    email: string | null;
  };
  tenancy: Awaited<ReturnType<typeof getTenancyById>>;
}) {
  const tenant = params.tenancy.tenants;
  const unit = params.tenancy.units;
  const property = unit?.properties;

  return {
    landlordSnapshot: {
      id: params.landlord.id,
      fullName: params.landlord.fullName,
      phoneNumber: params.landlord.phoneNumber ?? "",
      email: params.landlord.email,
    },
    tenantSnapshot: {
      id: tenant?.id ?? null,
      fullName: tenant?.full_name ?? null,
      phoneNumber: tenant?.phone_number ?? null,
      email: tenant?.email ?? null,
      homeAddress: tenant?.home_address ?? null,
    },
    propertySnapshot: {
      id: property?.id ?? null,
      propertyName: property?.property_name ?? null,
      address: property?.address ?? null,
      unitId: unit?.id ?? null,
      unitIdentifier: unit?.unit_identifier ?? null,
      buildingName: unit?.building_name ?? null,
      unitType: unit?.unit_type ?? null,
    },
    tenancySnapshot: {
      id: params.tenancy.id,
      tenancyReference: params.tenancy.tenancy_reference,
      rentAmount: params.tenancy.rent_amount,
      paymentFrequency: params.tenancy.payment_frequency,
      currencyCode: params.tenancy.currency_code,
      startDate: params.tenancy.start_date,
      endDate: params.tenancy.end_date,
      renewalNoticeDate: params.tenancy.renewal_notice_date,
      reminderIntervalDays: params.tenancy.reminder_interval_days,
      openingBalance: params.tenancy.opening_balance,
      openingBalanceNote: params.tenancy.opening_balance_note,
    },
  };
}

async function prepareFirstPaymentAfterAgreement(params: {
  agreement: TenancyAgreementDocumentRow;
}) {
  const supabase = createSupabaseAdminClient();
  const tenancy = await getTenancyById(supabase, params.agreement.tenancy_id);

  const guarantorRequired = await isGuarantorRequiredForAgreement({
    propertyId: tenancy.units?.properties?.id ?? null,
    unitId: tenancy.unit_id,
  });

  const guarantorCompleted = await hasCompletedGuarantorDetails(
    params.agreement.tenant_id,
  );

  const firstPayment =
    guarantorRequired && !guarantorCompleted
      ? null
      : await initializeFirstRentPaymentAfterAgreementAcceptance({
          tenancyId: params.agreement.tenancy_id,
        });

  return {
    firstPayment,
    guarantorRequired,
    guarantorCompleted,
  };
}

export async function getCurrentTenancyAgreementByTenancyId(tenancyId: string) {
  const landlord = await requireLandlordPlatformOperator();
  const supabase = await createSupabaseServerClient();

  const tenancy = await getTenancyById(supabase, tenancyId);

  if (tenancy.landlord_id !== landlord.id) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to view this agreement.",
      403,
    );
  }

  return getTenancyAgreementByTenancyId(supabase, tenancyId);
}

export async function generateTenancyAgreementForCurrentLandlord(
  input: GenerateTenancyAgreementInput,
) {
  const landlord = await requireLandlordPlatformOperator();
  const supabase = await createSupabaseServerClient();

  const tenancy = await getTenancyById(supabase, input.tenancyId);

  if (tenancy.landlord_id !== landlord.id) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to generate this agreement.",
      403,
    );
  }

  if (tenancy.tenancy_status !== "active") {
    throw new AppError(
      "TENANCY_NOT_ACTIVE",
      "Create an active tenancy record before generating the agreement document.",
      400,
    );
  }

  if (!isTenancyInAgreementSetup(tenancy)) {
    throw new AppError(
      "TENANCY_NOT_IN_SETUP",
      "Agreement generation is only available during the agreement setup stage.",
      400,
    );
  }

  if (!tenancy.charges_confirmed_at) {
    throw new AppError(
      "CHARGES_NOT_CONFIRMED",
      "Confirm the landlord charges before generating the agreement document.",
      400,
    );
  }

  const existingAgreement = await getTenancyAgreementByTenancyId(
    supabase,
    input.tenancyId,
  );

  if (existingAgreement) {
    return existingAgreement;
  }

  const credit = await consumeLandlordDocumentCredit({
    landlordId: landlord.id,
    product: "tenancy_agreement",
    workflowKey: tenancy.id,
  });
  if (!credit.allowed) {
    throw new AppError(
      "LANDLORD_AGREEMENT_CREDITS_REQUIRED",
      "Your free tenancy agreement has been used and no active paid credits remain. Purchase the ₦20,000 monthly bundle for 5 agreement credits.",
      402,
    );
  }

  let agreementCreated = false;
  try {
  const snapshots = buildSnapshots({
    landlord,
    tenancy,
  });

  const propertyRules = await getAgreementPropertyRules({
    propertyId: tenancy.units?.properties?.id ?? null,
    unitId: tenancy.unit_id,
  });

  const resolvedTemplate = await resolveAgreementTemplateBody({
    landlordId: landlord.id,
    propertyId: tenancy.units?.properties?.id ?? null,
  });

  const agreementBody = buildAgreementFromTemplate({
    templateBody: resolvedTemplate.templateBody,
    landlord,
    tenancy,
    propertyRules,
  });

  const agreement = await createTenancyAgreementDraft(supabase, {
    landlordId: landlord.id,
    tenantId: tenancy.tenant_id,
    tenancyId: tenancy.id,
    agreementBody,
    agreementTemplateId: resolvedTemplate.templateId,
    ...snapshots,
  });
  agreementCreated = true;

  await writeAuditLog({
    landlordId: landlord.id,
    tenantId: tenancy.tenant_id,
    tenancyId: tenancy.id,
    unitId: tenancy.unit_id,
    propertyId: tenancy.units?.properties?.id ?? null,
    actorProfileId: landlord.id,
    actorRole: AUDIT_ACTOR_ROLES.landlord,
    eventType: AUDIT_EVENT_TYPES.agreementGenerated,
    entityType: AUDIT_ENTITY_TYPES.agreement,
    entityId: agreement.id,
    description: "Tenancy agreement draft generated.",
    metadata: {
      agreement_id: agreement.id,
      tenancy_reference: tenancy.tenancy_reference,
      document_status: agreement.document_status,
    },
  });

  if (credit.creditType === "free" && !credit.replay) {
    await queueLandlordInAppNotification({
      landlordId: landlord.id,
      tenantId: tenancy.tenant_id,
      messageBody:
        "Your one free tenancy-agreement generation has been used. To generate agreements for more tenants, purchase the ₦20,000 monthly bundle for 5 tenancy-agreement PDF credits.",
    }).catch((error: unknown) => {
      console.error("Could not notify landlord that the free agreement was used.", {
        tenancyId: tenancy.id,
        error,
      });
    });
  }

  return agreement;
  } catch (error) {
    if (!credit.replay && !agreementCreated) {
      try {
        await releaseLandlordDocumentCredit({
          landlordId: landlord.id,
          product: "tenancy_agreement",
          workflowKey: tenancy.id,
        });
      } catch (releaseError) {
        console.error("Failed to restore landlord agreement credit.", {
          tenancyId: tenancy.id,
          releaseError,
        });
      }
    }
    throw error;
  }
}

export async function saveTenancyAgreementDraftForCurrentLandlord(
  input: SaveTenancyAgreementDraftInput,
) {
  const landlord = await requireLandlordPlatformOperator();
  const supabase = await createSupabaseServerClient();

  const agreement = await getTenancyAgreementById(supabase, input.agreementId);

  if (agreement.landlord_id !== landlord.id) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to edit this agreement.",
      403,
    );
  }

  if (agreement.document_status !== "draft") {
    throw new AppError(
      "AGREEMENT_LOCKED",
      "This agreement can no longer be edited.",
      400,
    );
  }

  const updatedAgreement = await updateTenancyAgreementDraft(supabase, {
    agreementId: input.agreementId,
    agreementBody: input.agreementBody,
  });

  await writeAuditLog({
    landlordId: landlord.id,
    tenantId: agreement.tenant_id,
    tenancyId: agreement.tenancy_id,
    actorProfileId: landlord.id,
    actorRole: AUDIT_ACTOR_ROLES.landlord,
    eventType: AUDIT_EVENT_TYPES.agreementSaved,
    entityType: AUDIT_ENTITY_TYPES.agreement,
    entityId: agreement.id,
    description: "Tenancy agreement draft saved.",
    metadata: {
      agreement_id: agreement.id,
      document_status: updatedAgreement.document_status,
    },
  });

  return updatedAgreement;
}

export async function finalizeTenancyAgreementForCurrentLandlord(
  input: FinalizeTenancyAgreementInput,
) {
  const landlord = await requireLandlordPlatformOperator();
  const supabase = await createSupabaseServerClient();

  const agreement = await getTenancyAgreementById(supabase, input.agreementId);

  if (agreement.landlord_id !== landlord.id) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to finalize this agreement.",
      403,
    );
  }

  if (agreement.document_status !== "draft") {
    throw new AppError(
      "AGREEMENT_NOT_DRAFT",
      "Only a draft agreement can be finalized.",
      400,
    );
  }

  const token = createAcceptanceToken();

  const updatedAgreement = await finalizeTenancyAgreement(supabase, {
    agreementId: input.agreementId,
    finalizedBy: landlord.id,
    tokenHash: token.tokenHash,
    tokenExpiresAt: token.expiresAt.toISOString(),
  });

  const deliveryDetails = buildAgreementDeliveryDetails({
    landlordName: landlord.fullName,
    agreement: updatedAgreement,
    acceptanceUrl: token.acceptanceUrl,
  });

  await writeAuditLog({
    landlordId: landlord.id,
    tenantId: updatedAgreement.tenant_id,
    tenancyId: updatedAgreement.tenancy_id,
    actorProfileId: landlord.id,
    actorRole: AUDIT_ACTOR_ROLES.landlord,
    eventType: AUDIT_EVENT_TYPES.agreementFinalized,
    entityType: AUDIT_ENTITY_TYPES.agreement,
    entityId: updatedAgreement.id,
    description: "Tenancy agreement finalized and acceptance link prepared.",
    metadata: {
      agreement_id: updatedAgreement.id,
      document_status: updatedAgreement.document_status,
      finalized_at: updatedAgreement.finalized_at,
      token_expires_at: updatedAgreement.tenant_acceptance_token_expires_at,
    },
  });

  return {
    agreement: updatedAgreement,
    acceptanceUrl: token.acceptanceUrl,
    ...deliveryDetails,
  };
}

export async function refreshTenancyAgreementAcceptanceLinkForCurrentLandlord(
  input: RefreshTenancyAgreementAcceptanceLinkInput,
) {
  const landlord = await requireLandlordPlatformOperator();
  const supabase = await createSupabaseServerClient();

  const agreement = await getTenancyAgreementById(supabase, input.agreementId);

  if (agreement.landlord_id !== landlord.id) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to create this agreement link.",
      403,
    );
  }

  if (
    agreement.document_status !== "sent_to_tenant" &&
    agreement.document_status !== "finalized"
  ) {
    throw new AppError(
      "AGREEMENT_LINK_NOT_AVAILABLE",
      "Finalize the agreement before creating the tenant acceptance link.",
      400,
    );
  }

  const token = createAcceptanceToken();

  const updatedAgreement = await refreshAgreementAcceptanceToken(supabase, {
    agreementId: input.agreementId,
    tokenHash: token.tokenHash,
    tokenExpiresAt: token.expiresAt.toISOString(),
  });

  const deliveryDetails = buildAgreementDeliveryDetails({
    landlordName: landlord.fullName,
    agreement: updatedAgreement,
    acceptanceUrl: token.acceptanceUrl,
  });

  await writeAuditLog({
    landlordId: landlord.id,
    tenantId: updatedAgreement.tenant_id,
    tenancyId: updatedAgreement.tenancy_id,
    actorProfileId: landlord.id,
    actorRole: AUDIT_ACTOR_ROLES.landlord,
    eventType: AUDIT_EVENT_TYPES.agreementAcceptanceLinkRefreshed,
    entityType: AUDIT_ENTITY_TYPES.agreement,
    entityId: updatedAgreement.id,
    description: "Tenancy agreement acceptance link refreshed.",
    metadata: {
      agreement_id: updatedAgreement.id,
      document_status: updatedAgreement.document_status,
      token_expires_at: updatedAgreement.tenant_acceptance_token_expires_at,
    },
  });

  return {
    agreement: updatedAgreement,
    acceptanceUrl: token.acceptanceUrl,
    ...deliveryDetails,
  };
}

export async function resolveTenancyAgreementAcceptanceToken(token: string) {
  const tokenHash = sha256Hex(token);
  const supabase = createSupabaseAdminClient();

  const agreement = await getTenancyAgreementByAcceptanceTokenHash(
    supabase,
    tokenHash,
  );

  if (!agreement) {
    throw new AppError(
      "INVALID_AGREEMENT_LINK",
      "This agreement link is invalid. Please ask the landlord for a new link.",
      404,
    );
  }

  if (!agreement.tenant_acceptance_token_expires_at) {
    throw new AppError(
      "INVALID_AGREEMENT_LINK",
      "This agreement link is invalid. Please ask the landlord for a new link.",
      404,
    );
  }

  const expiresAt = new Date(agreement.tenant_acceptance_token_expires_at);

  if (Number.isNaN(expiresAt.getTime()) || expiresAt < new Date()) {
    throw new AppError(
      "AGREEMENT_LINK_EXPIRED",
      "This agreement link has expired. Please ask the landlord for a new link.",
      410,
    );
  }

  return agreement;
}

export async function acceptTenancyAgreementFromTenant(
  input: AcceptTenancyAgreementInput & {
    ipAddress: string | null;
    userAgent: string | null;
  },
) {
  const agreement = await resolveTenancyAgreementAcceptanceToken(input.token);

  if (agreement.document_status === "accepted") {
    const pdfDownloadUrl = await createSignedTenancyAgreementPdfUrl(
      agreement.pdf_path,
    );

    const paymentStatus = await prepareFirstPaymentAfterAgreement({
      agreement,
    });

    return {
      agreement,
      pdfDownloadUrl,
      ...paymentStatus,
    };
  }

  if (agreement.document_status !== "sent_to_tenant") {
    throw new AppError(
      "AGREEMENT_NOT_READY",
      "This agreement is not ready for acceptance.",
      400,
    );
  }

  const supabase = createSupabaseAdminClient();

  const acceptedAgreement = await acceptTenancyAgreement(supabase, {
    agreementId: agreement.id,
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });

  await activateTenancyAfterAgreementAcceptance(acceptedAgreement.tenancy_id);

  const agreementWithPdf = await generateAndStoreTenancyAgreementPdf(
    supabase,
    acceptedAgreement,
  );

  const pdfDownloadUrl = await createSignedTenancyAgreementPdfUrl(
    agreementWithPdf.pdf_path,
  );

  await writeSystemAuditLog({
    landlordId: agreementWithPdf.landlord_id,
    tenantId: agreementWithPdf.tenant_id,
    tenancyId: agreementWithPdf.tenancy_id,
    eventType: AUDIT_EVENT_TYPES.agreementAccepted,
    entityType: AUDIT_ENTITY_TYPES.agreement,
    entityId: agreementWithPdf.id,
    description: "Tenant accepted tenancy agreement.",
    metadata: {
      agreement_id: agreementWithPdf.id,
      accepted_at: agreementWithPdf.tenant_accepted_at,
      ip_address: input.ipAddress,
      user_agent: input.userAgent,
      pdf_path: agreementWithPdf.pdf_path,
    },
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });

  const paymentStatus = await prepareFirstPaymentAfterAgreement({
    agreement: agreementWithPdf,
  });

  return {
    agreement: agreementWithPdf,
    pdfDownloadUrl,
    ...paymentStatus,
  };
}

export async function getTenantAgreementAcceptanceStatus(token: string) {
  const agreement = await resolveTenancyAgreementAcceptanceToken(token);
  const supabase = createSupabaseAdminClient();

  const tenancy = await getTenancyById(supabase, agreement.tenancy_id);

  const guarantorRequired = await isGuarantorRequiredForAgreement({
    propertyId: tenancy.units?.properties?.id ?? null,
    unitId: tenancy.unit_id,
  });

  const guarantorCompleted = await hasCompletedGuarantorDetails(
    agreement.tenant_id,
  );

  const pdfDownloadUrl =
    agreement.document_status === "accepted"
      ? await createSignedTenancyAgreementPdfUrl(agreement.pdf_path)
      : null;

  return {
    agreement,
    pdfDownloadUrl,
    guarantorRequired,
    guarantorCompleted,
  };
}

export async function submitAgreementGuarantorAndPreparePayment(
  input: SubmitAgreementGuarantorInput,
) {
  const agreement = await resolveTenancyAgreementAcceptanceToken(input.token);

  if (agreement.document_status !== "accepted") {
    throw new AppError(
      "AGREEMENT_NOT_ACCEPTED",
      "Accept the tenancy agreement before completing guarantor details.",
      400,
    );
  }

  const supabase = createSupabaseAdminClient();
  const tenancy = await getTenancyById(supabase, agreement.tenancy_id);

  const guarantorRequired = await isGuarantorRequiredForAgreement({
    propertyId: tenancy.units?.properties?.id ?? null,
    unitId: tenancy.unit_id,
  });

  if (!guarantorRequired) {
    throw new AppError(
      "GUARANTOR_NOT_REQUIRED",
      "Guarantor details are not required for this agreement.",
      400,
    );
  }

  await replaceTenantGuarantor(supabase, {
    tenantId: agreement.tenant_id,
    fullName: input.fullName,
    phoneNumber: input.phoneNumber,
    email: input.email ?? null,
    address: input.address,
    relationshipToTenant: input.relationshipToTenant,
    idDocumentPath: null,
  });

  await writeSystemAuditLog({
    landlordId: agreement.landlord_id,
    tenantId: agreement.tenant_id,
    tenancyId: agreement.tenancy_id,
    eventType: AUDIT_EVENT_TYPES.tenantUpdated,
    entityType: AUDIT_ENTITY_TYPES.tenant,
    entityId: agreement.tenant_id,
    description:
      "Tenant guarantor details submitted after agreement acceptance.",
    metadata: {
      agreement_id: agreement.id,
      guarantor_name: input.fullName,
      relationship_to_tenant: input.relationshipToTenant,
    },
  });

  const firstPayment = await initializeFirstRentPaymentAfterAgreementAcceptance(
    {
      tenancyId: agreement.tenancy_id,
    },
  );

  const pdfDownloadUrl = await createSignedTenancyAgreementPdfUrl(
    agreement.pdf_path,
  );

  return {
    agreement,
    pdfDownloadUrl,
    firstPayment,
    guarantorRequired,
    guarantorCompleted: true,
  };
}

export async function generateTenancyAgreementPdfForCurrentLandlord(
  input: GenerateTenancyAgreementPdfInput,
) {
  const landlord = await requireLandlordPlatformOperator();
  const supabase = await createSupabaseServerClient();

  const agreement = await getTenancyAgreementById(supabase, input.agreementId);

  if (agreement.landlord_id !== landlord.id) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to generate this PDF.",
      403,
    );
  }

  const agreementWithPdf = await generateAndStoreTenancyAgreementPdf(
    supabase,
    agreement,
  );

  const pdfDownloadUrl = await createSignedTenancyAgreementPdfUrl(
    agreementWithPdf.pdf_path,
  );

  return {
    agreement: agreementWithPdf,
    pdfDownloadUrl,
  };
}

export async function getCurrentTenancyAgreementPdfDownloadUrl(
  agreementId: string,
) {
  const landlord = await requireLandlordPlatformOperator();
  const supabase = await createSupabaseServerClient();

  const agreement = await getTenancyAgreementById(supabase, agreementId);

  if (agreement.landlord_id !== landlord.id) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to download this agreement PDF.",
      403,
    );
  }

  return createSignedTenancyAgreementPdfUrl(agreement.pdf_path);
}

export async function getTenantAgreementPdfDownloadUrlFromToken(token: string) {
  const agreement = await resolveTenancyAgreementAcceptanceToken(token);

  if (agreement.document_status !== "accepted") {
    return null;
  }

  return createSignedTenancyAgreementPdfUrl(agreement.pdf_path);
}
