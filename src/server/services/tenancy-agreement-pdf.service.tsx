import "server-only";

import { AppError } from "@/server/errors/app-error";
import type { TenancyAgreementDocumentRow } from "@/server/repositories/tenancy-agreements.repository";
import { updateTenancyAgreementPdfPath } from "@/server/repositories/tenancy-agreements.repository";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PublicGeneratedAgreementRow } from "@/server/repositories/public-agreement-generator.repository";
import { renderPublicGeneratedAgreementPdf } from "@/server/services/public-agreement-pdf.service";
import { uploadTenancyAgreementPdf } from "@/server/services/storage.service";

function toPublicAgreement(
  agreement: TenancyAgreementDocumentRow,
): PublicGeneratedAgreementRow {
  const body = agreement.finalized_body || agreement.agreement_body;
  const landlord = agreement.landlord_snapshot;
  const tenant = agreement.tenant_snapshot;
  const property = agreement.property_snapshot;
  const tenancy = agreement.tenancy_snapshot;
  return {
    id: agreement.id,
    lead_id: null,
    owner_profile_id: agreement.landlord_id,
    existing_property_id:
      typeof property.id === "string" ? property.id : null,
    existing_tenant_id: agreement.tenant_id,
    existing_tenancy_id: agreement.tenancy_id,
    existing_agreement_id: agreement.id,
    landlord_full_name:
      typeof landlord.fullName === "string" ? landlord.fullName : "Landlord",
    landlord_phone_number:
      typeof landlord.phoneNumber === "string" ? landlord.phoneNumber : "",
    landlord_email:
      typeof landlord.email === "string" ? landlord.email : null,
    tenant_full_name:
      typeof tenant.fullName === "string" ? tenant.fullName : "Tenant",
    tenant_phone_number:
      typeof tenant.phoneNumber === "string" ? tenant.phoneNumber : "",
    property_name:
      typeof property.propertyName === "string" ? property.propertyName : null,
    property_address:
      typeof property.address === "string" ? property.address : "",
    unit_identifier:
      typeof property.unitIdentifier === "string"
        ? property.unitIdentifier
        : null,
    city_state: "",
    rent_amount:
      typeof tenancy.rentAmount === "number" ? tenancy.rentAmount : 0,
    currency_code:
      typeof tenancy.currencyCode === "string" ? tenancy.currencyCode : "NGN",
    tenancy_start_date:
      typeof tenancy.startDate === "string" ? tenancy.startDate : "",
    tenancy_end_date:
      typeof tenancy.endDate === "string" ? tenancy.endDate : "",
    tenancy_duration_months: 12,
    agreement_title: agreement.title,
    agreement_snapshot: {
      landlord_snapshot: landlord,
      tenant_snapshot: tenant,
      property_snapshot: property,
      tenancy_snapshot: tenancy,
      agreement_body: body,
    },
    pdf_path: agreement.pdf_path,
    watermark_status: "removed",
    document_status: "stored",
    whatsapp_message: null,
    download_token_hash: null,
    download_token_expires_at: null,
    claim_token_hash: null,
    claim_token_expires_at: null,
    metadata: {
      agreement_tier: "paid",
      accepted_at: agreement.tenant_accepted_at,
    },
    created_at: agreement.created_at,
    updated_at: agreement.updated_at,
    claimed_at: null,
  };
}

function createPdfPath(agreement: TenancyAgreementDocumentRow) {
  return [
    agreement.landlord_id,
    agreement.tenant_id,
    agreement.tenancy_id,
    `${agreement.id}.pdf`,
  ].join("/");
}

export async function generateAndStoreTenancyAgreementPdf(
  supabase: SupabaseClient,
  agreement: TenancyAgreementDocumentRow,
) {
  if (
    agreement.document_status !== "sent_to_tenant" &&
    agreement.document_status !== "accepted"
  ) {
    throw new AppError(
      "AGREEMENT_PDF_NOT_READY",
      "Finalize the agreement before generating a PDF.",
      400,
    );
  }

  const pdfBuffer = await renderPublicGeneratedAgreementPdf(
    toPublicAgreement(agreement),
  );

  const pdfPath = createPdfPath(agreement);

  await uploadTenancyAgreementPdf({
    path: pdfPath,
    pdfBuffer,
  });

  return updateTenancyAgreementPdfPath(supabase, {
    agreementId: agreement.id,
    pdfPath,
  });
}
