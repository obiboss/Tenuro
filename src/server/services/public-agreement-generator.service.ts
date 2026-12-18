import "server-only";

import crypto from "node:crypto";
import {
  addDaysToDateOnly,
  calculateAnchoredRentCycleDate,
} from "@/lib/rent-cycle";
import { AppError } from "@/server/errors/app-error";
import {
  createAgreementUsageEvent,
  createPublicGeneratedAgreement,
  getPublicGeneratedAgreementById,
  updatePublicGeneratedAgreementWhatsappMessage,
  type PublicGeneratedAgreementRow,
} from "@/server/repositories/public-agreement-generator.repository";
import { createPublicToolLead } from "@/server/repositories/public-tool-leads.repository";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import {
  consumePublicDocumentCredit,
  createPublicDocumentIdentityFingerprints,
  releasePublicDocumentCredit,
} from "@/server/services/public-document-entitlement.service";
import type {
  PublicAgreementDuration,
  PublicAgreementGeneratorInput,
  PublicAgreementRentFrequency,
  PublicAgreementUse,
} from "@/server/validators/public-agreement-generator.schema";

export type GeneratedPublicAgreementPreview = {
  leadId: string;
  agreementId: string;
  title: string;
  landlordFullName: string;
  tenantFullName: string;
  tenantPhoneNumber: string;
  propertyLabel: string;
  rentAmount: number;
  rentFrequency: string;
  tenancyStartDate: string;
  tenancyEndDate: string;
  tenancyDurationMonths: number;
  agreementBody: string;
  watermarkText: string;
  downloadUrl: string;
  whatsappMessage: string;
  claimUrl: string;
  remainingAgreements: number;
  agreementTier: "free" | "paid";
};

function getAppUrl() {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();

  if (appUrl) {
    return appUrl.replace(/\/$/, "");
  }

  const vercelProjectUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();

  if (vercelProjectUrl) {
    return `https://${vercelProjectUrl
      .replace(/^https?:\/\//, "")
      .replace(/\/$/, "")}`;
  }

  const vercelUrl = process.env.VERCEL_URL?.trim();

  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  }

  return "http://localhost:3000";
}

function createSecureToken() {
  return crypto.randomBytes(32).toString("base64url");
}

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function hashPublicAgreementToken(token: string) {
  return hashToken(token);
}

function hashesMatch(params: { token: string; storedHash: string }) {
  const receivedHash = hashToken(params.token);
  const receivedBuffer = Buffer.from(receivedHash, "hex");
  const storedBuffer = Buffer.from(params.storedHash, "hex");

  return (
    receivedBuffer.length === storedBuffer.length &&
    crypto.timingSafeEqual(receivedBuffer, storedBuffer)
  );
}

function createDownloadExpiry() {
  const expiry = new Date();
  expiry.setDate(expiry.getDate() + 30);

  return expiry.toISOString();
}

function createClaimExpiry() {
  const expiry = new Date();
  expiry.setDate(expiry.getDate() + 30);

  return expiry.toISOString();
}

function buildDownloadUrl(params: { agreementId: string; token: string }) {
  return `${getAppUrl()}/agreement-generator/download/${encodeURIComponent(
    params.agreementId,
  )}?token=${encodeURIComponent(params.token)}`;
}

function buildClaimUrl(params: { agreementId: string; token: string }) {
  return `${getAppUrl()}/agreement-generator/claim/${encodeURIComponent(
    params.agreementId,
  )}?token=${encodeURIComponent(params.token)}`;
}

function formatDate(value: string | null) {
  if (!value) {
    return "____________________";
  }

  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "long",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

function formatMoney(amount: number, currencyCode = "NGN") {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: currencyCode,
    maximumFractionDigits: 0,
  }).format(amount);
}

function calculateTenancyEndDate(
  startDate: string,
  duration: PublicAgreementDuration,
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    throw new AppError(
      "INVALID_TENANCY_START_DATE",
      "Enter a valid tenancy start date.",
      400,
    );
  }

  const monthsByDuration: Record<PublicAgreementDuration, number> = {
    "6_months": 6,
    "1_year": 12,
    "2_years": 24,
  };

  const months = monthsByDuration[duration];
  const paymentFrequency = months === 6 ? "biannual" : "annual";
  const cycleIndex = months === 24 ? 2 : 1;

  try {
    const nextPeriodStart = calculateAnchoredRentCycleDate({
      anchorDate: startDate,
      paymentFrequency,
      cycleIndex,
    });

    return {
      tenancyEndDate: addDaysToDateOnly(nextPeriodStart, -1),
      tenancyDurationMonths: months,
    };
  } catch {
    throw new AppError(
      "INVALID_TENANCY_START_DATE",
      "Enter a valid tenancy start date.",
      400,
    );
  }
}

function cleanOptional(value: string | null | undefined) {
  const cleaned = value?.trim();

  return cleaned ? cleaned : null;
}

function rentFrequencyLabel(value: PublicAgreementRentFrequency) {
  const labels: Record<PublicAgreementRentFrequency, string> = {
    annual: "year",
    monthly: "month",
    quarterly: "quarter",
    biannual: "six months",
  };

  return labels[value];
}

function propertyUseLabel(value: PublicAgreementUse) {
  const labels: Record<PublicAgreementUse, string> = {
    residential: "residential purposes",
    commercial: "approved commercial purposes",
    mixed_use: "approved mixed residential and commercial purposes",
  };

  return labels[value];
}

function buildPropertyLabel(input: PublicAgreementGeneratorInput) {
  return [
    cleanOptional(input.propertyName),
    cleanOptional(input.unitIdentifier),
    input.propertyAddress,
    input.cityState,
  ]
    .filter(Boolean)
    .join(", ");
}

function buildPublicAgreementBody(params: {
  input: PublicAgreementGeneratorInput;
  tenancyEndDate: string;
}) {
  const landlordEmail =
    cleanOptional(params.input.landlordEmail) ?? "____________________";
  const tenantEmail =
    cleanOptional(params.input.tenantEmail) ?? "____________________";
  const landlordAddress = cleanOptional(params.input.landlordAddress);
  const tenantAddress = cleanOptional(params.input.tenantAddress);
  const propertyName =
    cleanOptional(params.input.propertyName) ?? "____________________";
  const specialTerms =
    cleanOptional(params.input.specialTerms) ?? "No special terms added.";
  const propertyRules =
    cleanOptional(params.input.propertyRules) ??
    "No additional property requirements were selected.";
  const cautionDepositText =
    params.input.cautionDepositAmount > 0
      ? `The Tenant shall pay a refundable caution/security deposit of ${formatMoney(
          params.input.cautionDepositAmount,
        )}.`
      : "No caution/security deposit is payable under this Agreement.";
  const noticeText = params.input.terminationNoticeMonths
    ? `The parties select ${params.input.terminationNoticeMonths} month${params.input.terminationNoticeMonths === "1" ? "" : "s"} written notice to end the tenancy, subject to any mandatory notice period under the law applicable to the premises.`
    : "The legally required written notice applies, subject to the law applicable to the premises.";

  return `TENANCY AGREEMENT

THIS TENANCY AGREEMENT is made on the date this document is generated by the Landlord.

BETWEEN:

LANDLORD:
${params.input.landlordFullName}
Phone Number: ${params.input.landlordPhoneNumber}
Email: ${landlordEmail}
${landlordAddress ? `Address: ${landlordAddress}` : ""}

AND

TENANT:
${params.input.tenantFullName}
Phone Number: ${params.input.tenantPhoneNumber}
Email: ${tenantEmail}
${tenantAddress ? `Address: ${tenantAddress}` : ""}

1. PREMISES

The Landlord lets to the Tenant the premises known as:

Property: ${propertyName}
Unit: ${cleanOptional(params.input.unitIdentifier) ?? "Whole property"}
Address: ${params.input.propertyAddress}
Location: ${params.input.cityState}

2. TERM

The tenancy shall commence on ${formatDate(params.input.tenancyStartDate)}
and shall end on ${formatDate(params.tenancyEndDate)} unless renewed or terminated in accordance with this Agreement and applicable law.

The Tenant should tell the Landlord whether they wish to renew at least ${params.input.renewalNoticeDays} days before the end date. Any renewal requires the parties' agreement.

3. RENT

The Tenant shall pay rent in the sum of ${formatMoney(
    params.input.rentAmount,
  )} per ${rentFrequencyLabel(params.input.rentFrequency)}.

Payment shall be due in accordance with the agreed payment frequency and the tenancy record maintained on BOPA (Boldverse Property).

4. CAUTION / SECURITY DEPOSIT

${cautionDepositText}

The deposit shall be refunded at the end of tenancy subject to:
- No damage beyond normal wear and tear
- No outstanding bills, rent, service charge, or other liabilities
- Compliance with all tenancy obligations
- Return of the premises in acceptable condition

5. USE OF PREMISES

The premises shall be used strictly for lawful ${propertyUseLabel(
    params.input.propertyUse,
  )} only.

The Tenant shall not use the premises for illegal, dangerous, nuisance-causing, or unauthorized activities.

6. PROPERTY REQUIREMENTS

The Tenant agrees to comply with the following property requirements selected for this premises:

${propertyRules}

7. TENANT’S OBLIGATIONS

The Tenant agrees to:
a. Pay rent promptly when due
b. Maintain the premises in good and tenantable condition
c. Keep the premises clean and safe
d. Not make structural alterations without the Landlord’s written consent
e. Not sublet, assign, or transfer possession without the Landlord’s written consent
f. Observe all estate, compound, community, and building rules
g. Pay utility bills and service charges assigned to the Tenant
h. Notify the Landlord promptly of major repairs or damage
i. Avoid causing nuisance, disturbance, or damage to other occupants or neighbours

8. LANDLORD’S OBLIGATIONS

The Landlord agrees to:
a. Ensure peaceful possession of the premises by the Tenant
b. Carry out structural repairs where necessary and where such repair is not caused by the Tenant
c. Not interfere unreasonably with the Tenant’s quiet enjoyment
d. Maintain records of rent payments and tenancy documents through BOPA (Boldverse Property) where applicable

9. UTILITIES / SERVICE CHARGES

Unless otherwise agreed in writing, the Tenant shall be responsible for electricity bills, water bills, waste disposal charges, estate dues, service charges, and other utilities consumed or assigned to the premises during the tenancy.

10. REPAIRS / DAMAGES

Any damage caused by the Tenant, the Tenant’s family, visitors, agents, or occupants beyond normal wear and tear shall be repaired at the Tenant’s cost.

The Landlord shall be responsible for structural repairs not caused by the Tenant.

11. INSPECTION

The Landlord or authorized agent may inspect the premises upon giving reasonable notice to the Tenant, except in emergencies.

12. TERMINATION / NOTICE TO QUIT

${noticeText}

13. BREACH / DEFAULT

Failure to pay rent when due, misuse of premises, unauthorized subletting, property damage, illegal activity, or breach of material terms may result in termination in accordance with applicable law.

14. GOVERNING LAW

This Agreement shall be governed by the laws of the Federal Republic of Nigeria and applicable state tenancy laws.

15. DIGITAL RECORD AND ACCEPTANCE

Where this Agreement is reviewed or accepted through BOPA (Boldverse Property), the digital acceptance record, timestamp, and stored document copy shall serve as evidence that the Tenant reviewed and accepted the terms. The parties may also print and sign a hard copy for physical record purposes.

16. SPECIAL TERMS

${specialTerms}

SIGNED:

_____________________________
LANDLORD / AGENT

Date: _______________________


_____________________________
TENANT

Date: _______________________


WITNESSES:

1. Name: ____________________
Signature: _________________

2. Name: ____________________
Signature: _________________
`;
}

function buildAgreementWhatsappMessage(params: {
  agreementTitle: string;
  landlordFullName: string;
  tenantFullName: string;
  propertyLabel: string;
  tenancyStartDate: string;
  tenancyEndDate: string;
  downloadUrl: string;
}) {
  return [
    `${params.agreementTitle}`,
    "",
    `Landlord: ${params.landlordFullName}`,
    `Tenant: ${params.tenantFullName}`,
    `Property: ${params.propertyLabel}`,
    `Tenancy period: ${formatDate(params.tenancyStartDate)} - ${formatDate(
      params.tenancyEndDate,
    )}`,
    `Download PDF: ${params.downloadUrl}`,
    "",
    "Generated with BOPA — boldverseproperty.com",
  ].join("\n");
}

export async function generatePublicTenancyAgreementPreview(
  input: PublicAgreementGeneratorInput,
): Promise<GeneratedPublicAgreementPreview> {
  const supabase = createSupabaseAdminClient();

  const { tenancyEndDate, tenancyDurationMonths } = calculateTenancyEndDate(
    input.tenancyStartDate,
    input.tenancyDuration,
  );

  const landlordEmail = cleanOptional(input.landlordEmail);
  const tenantEmail = cleanOptional(input.tenantEmail);
  const propertyName = cleanOptional(input.propertyName);
  const unitIdentifier = cleanOptional(input.unitIdentifier);
  const propertyLabel = buildPropertyLabel(input);
  const agreementTitle = "Tenancy Agreement";
  const agreementBody = buildPublicAgreementBody({
    input,
    tenancyEndDate,
  });

  const downloadToken = createSecureToken();
  const downloadTokenHash = hashToken(downloadToken);
  const downloadTokenExpiresAt = createDownloadExpiry();

  const claimToken = createSecureToken();
  const claimTokenHash = hashToken(claimToken);
  const claimTokenExpiresAt = createClaimExpiry();

  const lead = await createPublicToolLead(supabase, {
    landlordFullName: input.landlordFullName,
    landlordPhoneNumber: input.landlordPhoneNumber,
    landlordEmail,
    sourceTool: "agreement",
    sourcePath: input.sourcePath,
    sourceLocation: null,
    metadata: {
      acquisition_channel: "public_agreement_generator",
      tenancy_duration: input.tenancyDuration,
      property_use: input.propertyUse,
    },
  });

  const agreementSnapshot = {
    title: agreementTitle,
    landlord_snapshot: {
      fullName: input.landlordFullName,
      phoneNumber: input.landlordPhoneNumber,
      email: landlordEmail,
      address: cleanOptional(input.landlordAddress),
    },
    tenant_snapshot: {
      fullName: input.tenantFullName,
      phoneNumber: input.tenantPhoneNumber,
      email: tenantEmail,
      address: cleanOptional(input.tenantAddress),
    },
    property_snapshot: {
      propertyName,
      address: input.propertyAddress,
      unitIdentifier,
      cityState: input.cityState,
      propertyUse: input.propertyUse,
    },
    tenancy_snapshot: {
      rentAmount: input.rentAmount,
      paymentFrequency: input.rentFrequency,
      currencyCode: "NGN",
      startDate: input.tenancyStartDate,
      endDate: tenancyEndDate,
      renewalNoticeDays: input.renewalNoticeDays,
      terminationNoticeMonths: input.terminationNoticeMonths,
      cautionDepositAmount: input.cautionDepositAmount,
    },
    agreement_body: agreementBody,
    watermark:
      input.agreementTier === "paid"
        ? null
        : "Generated with BOPA — boldverseproperty.com",
  };

  const agreement = await createPublicGeneratedAgreement(supabase, {
    leadId: lead.id,
    landlordFullName: input.landlordFullName,
    landlordPhoneNumber: input.landlordPhoneNumber,
    landlordEmail,
    tenantFullName: input.tenantFullName,
    tenantPhoneNumber: input.tenantPhoneNumber,
    propertyName,
    propertyAddress: input.propertyAddress,
    unitIdentifier,
    cityState: input.cityState,
    rentAmount: input.rentAmount,
    tenancyStartDate: input.tenancyStartDate,
    tenancyEndDate,
    tenancyDurationMonths,
    agreementTitle,
    agreementSnapshot,
    watermarkStatus: input.agreementTier === "paid" ? "removed" : "watermarked",
    downloadTokenHash,
    downloadTokenExpiresAt,
    claimTokenHash,
    claimTokenExpiresAt,
    metadata: {
      acquisition_channel: "public_agreement_generator",
      agreement_tier: input.agreementTier,
      rent_frequency: input.rentFrequency,
      property_use: input.propertyUse,
      caution_deposit_amount: input.cautionDepositAmount,
      renewal_notice_days: input.renewalNoticeDays,
      termination_notice_months: input.terminationNoticeMonths || null,
    },
  });

  const downloadUrl = buildDownloadUrl({
    agreementId: agreement.id,
    token: downloadToken,
  });

  const claimUrl = buildClaimUrl({
    agreementId: agreement.id,
    token: claimToken,
  });

  const whatsappMessage = buildAgreementWhatsappMessage({
    agreementTitle,
    landlordFullName: input.landlordFullName,
    tenantFullName: input.tenantFullName,
    propertyLabel,
    tenancyStartDate: input.tenancyStartDate,
    tenancyEndDate,
    downloadUrl,
  });

  const updatedAgreement = await updatePublicGeneratedAgreementWhatsappMessage(
    supabase,
    {
      agreementId: agreement.id,
      whatsappMessage,
    },
  );

  const identity = createPublicDocumentIdentityFingerprints({
    landlordFullName: input.landlordFullName,
    landlordPhoneNumber: input.landlordPhoneNumber,
    propertyAddress: input.propertyAddress,
  });
  const entitlement = await consumePublicDocumentCredit({
    ...identity,
    product: "tenancy_agreement",
    requirePaid: input.agreementTier === "paid",
  });

  try {
    await createAgreementUsageEvent(supabase, {
      leadId: lead.id,
      agreementId: updatedAgreement.id,
      eventType: "agreement_generated",
      sourcePath: input.sourcePath,
      workflowKey: updatedAgreement.id,
      metadata: {
        agreement_tier: input.agreementTier,
        tenancy_duration_months: tenancyDurationMonths,
        rent_amount: input.rentAmount,
        rent_frequency: input.rentFrequency,
        property_use: input.propertyUse,
        has_pdf_download: true,
        has_whatsapp_share: true,
        has_account_claim: true,
      },
    });
  } catch (error) {
    try {
      await releasePublicDocumentCredit({
        supplyingEntitlementId: entitlement.supplyingEntitlementId,
        supplyingPackageId: entitlement.supplyingPackageId,
        product: "tenancy_agreement",
        creditType: entitlement.creditType!,
      });
    } catch (releaseError) {
      console.error(
        "Failed to restore agreement credit after generation failure.",
        {
          agreementId: updatedAgreement.id,
          releaseError,
        },
      );
    }
    throw error;
  }

  return {
    leadId: lead.id,
    agreementId: updatedAgreement.id,
    title: updatedAgreement.agreement_title,
    landlordFullName: updatedAgreement.landlord_full_name,
    tenantFullName: updatedAgreement.tenant_full_name,
    tenantPhoneNumber: input.tenantPhoneNumber,
    propertyLabel,
    rentAmount: Number(updatedAgreement.rent_amount),
    rentFrequency: rentFrequencyLabel(input.rentFrequency),
    tenancyStartDate: updatedAgreement.tenancy_start_date,
    tenancyEndDate: updatedAgreement.tenancy_end_date,
    tenancyDurationMonths: updatedAgreement.tenancy_duration_months,
    agreementBody,
    watermarkText:
      input.agreementTier === "paid"
        ? ""
        : "Generated with BOPA — boldverseproperty.com",
    downloadUrl,
    whatsappMessage,
    claimUrl,
    remainingAgreements: entitlement.remaining,
    agreementTier: input.agreementTier,
  };
}

export async function getPublicGeneratedAgreementForDownload(params: {
  agreementId: string;
  token: string;
}): Promise<PublicGeneratedAgreementRow> {
  const supabase = createSupabaseAdminClient();
  const agreement = await getPublicGeneratedAgreementById(
    supabase,
    params.agreementId,
  );

  if (!agreement.download_token_hash || !agreement.download_token_expires_at) {
    throw new AppError(
      "PUBLIC_AGREEMENT_DOWNLOAD_NOT_READY",
      "This agreement download is not ready.",
      404,
    );
  }

  if (
    !hashesMatch({
      token: params.token,
      storedHash: agreement.download_token_hash,
    })
  ) {
    throw new AppError(
      "PUBLIC_AGREEMENT_DOWNLOAD_INVALID",
      "This agreement download link is invalid.",
      401,
    );
  }

  if (new Date(agreement.download_token_expires_at).getTime() < Date.now()) {
    throw new AppError(
      "PUBLIC_AGREEMENT_DOWNLOAD_EXPIRED",
      "This agreement download link has expired. Please generate a fresh agreement.",
      410,
    );
  }

  await createAgreementUsageEvent(supabase, {
    leadId: agreement.lead_id,
    agreementId: agreement.id,
    eventType: "agreement_downloaded",
    sourcePath: "/agreement-generator/download",
    workflowKey: agreement.id,
    metadata: {
      agreement_title: agreement.agreement_title,
    },
  });

  return agreement;
}

export async function recordPublicAgreementWhatsappShare(params: {
  agreementId: string;
  token: string;
}) {
  const agreement = await getPublicGeneratedAgreementForDownload(params);
  await createAgreementUsageEvent(createSupabaseAdminClient(), {
    leadId: agreement.lead_id,
    agreementId: agreement.id,
    eventType: "agreement_whatsapp_shared",
    sourcePath: "/api/public-tools/agreement/activity",
    workflowKey: agreement.id,
    metadata: { agreement_title: agreement.agreement_title },
  });
}
