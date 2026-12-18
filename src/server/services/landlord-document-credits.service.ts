import "server-only";

import crypto from "node:crypto";
import { AppError } from "@/server/errors/app-error";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import {
  initializeStandardPaystackTransaction,
  verifyPaystackTransaction,
} from "@/server/services/paystack.service";
import type { ServerSessionUser } from "@/server/types/auth.types";

export type LandlordDocumentProduct = "receipt" | "tenancy_agreement";

const PACKAGES: Record<
  LandlordDocumentProduct,
  { amountKobo: number; credits: number; amountNaira: number }
> = {
  receipt: { amountKobo: 500_000, credits: 10, amountNaira: 5_000 },
  tenancy_agreement: {
    amountKobo: 2_000_000,
    credits: 5,
    amountNaira: 20_000,
  },
};

function getAppUrl() {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!configured) {
    throw new AppError("APP_URL_MISSING", "Payment callback is not configured.", 500);
  }
  const url = new URL(configured);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    (process.env.NODE_ENV === "production" &&
      ["localhost", "127.0.0.1", "::1"].includes(url.hostname))
  ) {
    throw new AppError("APP_URL_INVALID", "Payment callback is not configured.", 500);
  }
  return url.origin;
}

export async function getLandlordDocumentCreditSummary(
  landlordId: string,
  product: LandlordDocumentProduct,
) {
  const supabase = createSupabaseAdminClient();
  const [{ data: entitlement, error: entitlementError }, { data: packages, error: packagesError }] =
    await Promise.all([
      supabase
        .from("landlord_document_entitlements")
        .select("free_used")
        .eq("landlord_id", landlordId)
        .eq("product_type", product)
        .maybeSingle<{ free_used: boolean }>(),
      supabase
        .from("landlord_document_credit_packages")
        .select("credits_remaining, expires_at")
        .eq("landlord_id", landlordId)
        .eq("product_type", product)
        .gt("expires_at", new Date().toISOString())
        .gt("credits_remaining", 0)
        .order("expires_at", { ascending: true })
        .returns<{ credits_remaining: number; expires_at: string }[]>(),
    ]);
  if (entitlementError) throw entitlementError;
  if (packagesError) throw packagesError;
  const activePackages = packages ?? [];
  return {
    freeRemaining: entitlement?.free_used ? 0 : 1,
    paidRemaining: activePackages.reduce(
      (total, creditPackage) => total + Number(creditPackage.credits_remaining),
      0,
    ),
    paidExpiresAt: activePackages[0]?.expires_at ?? null,
    package: PACKAGES[product],
  };
}

export async function consumeLandlordDocumentCredit(params: {
  landlordId: string;
  product: LandlordDocumentProduct;
  workflowKey: string;
}) {
  const { data, error } = await createSupabaseAdminClient().rpc(
    "consume_landlord_document_credit",
    {
      p_landlord_id: params.landlordId,
      p_product_type: params.product,
      p_workflow_key: params.workflowKey,
    },
  );
  if (error) throw error;
  if (!data || typeof data !== "object" || !("allowed" in data)) {
    throw new AppError(
      "LANDLORD_DOCUMENT_CREDIT_FAILED",
      "Document credits could not be checked.",
      500,
    );
  }
  const result = data as {
    allowed: boolean;
    credit_type?: "free" | "paid";
    replay?: boolean;
  };
  return {
    allowed: result.allowed,
    creditType: result.credit_type,
    replay: result.replay ?? false,
  };
}

export async function releaseLandlordDocumentCredit(params: {
  landlordId: string;
  product: LandlordDocumentProduct;
  workflowKey: string;
}) {
  const { data, error } = await createSupabaseAdminClient().rpc(
    "release_landlord_document_credit",
    {
      p_landlord_id: params.landlordId,
      p_product_type: params.product,
      p_workflow_key: params.workflowKey,
    },
  );
  if (error) throw error;
  if (data !== true) {
    throw new Error("The document credit could not be restored.");
  }
}

export async function initializeLandlordDocumentPackage(params: {
  landlord: ServerSessionUser;
  product: LandlordDocumentProduct;
  email: string;
}) {
  const config = PACKAGES[params.product];
  const email = params.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new AppError(
      "DOCUMENT_PAYMENT_EMAIL_INVALID",
      "Enter a valid email address for your payment receipt.",
      400,
    );
  }
  const reference = `BOPA-LDC-${crypto.randomBytes(16).toString("hex").toUpperCase()}`;
  const supabase = createSupabaseAdminClient();
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count, error: countError } = await supabase
    .from("landlord_document_payment_intents")
    .select("reference", { count: "exact", head: true })
    .eq("landlord_id", params.landlord.id)
    .gte("created_at", since);
  if (countError) throw countError;
  if ((count ?? 0) >= 5) {
    throw new AppError(
      "DOCUMENT_PAYMENT_RATE_LIMITED",
      "Too many document-credit payment attempts. Wait a minute before trying again.",
      429,
    );
  }
  const { error } = await supabase.from("landlord_document_payment_intents").insert({
    reference,
    landlord_id: params.landlord.id,
    product_type: params.product,
    expected_amount_kobo: config.amountKobo,
    credit_count: config.credits,
    currency: "NGN",
    status: "pending",
  });
  if (error) throw error;

  try {
    const initialized = await initializeStandardPaystackTransaction({
      email,
      amountKobo: config.amountKobo,
      reference,
      callbackUrl: `${getAppUrl()}/api/landlord/document-credits/verify?reference=${encodeURIComponent(reference)}`,
      currencyCode: "NGN",
      metadata: {
        product_type: params.product,
        landlord_profile_id: params.landlord.id,
        credits: config.credits,
      },
    });
    return { ...initialized, reference, amountNaira: config.amountNaira, credits: config.credits };
  } catch (error) {
    const { error: updateError } = await supabase
      .from("landlord_document_payment_intents")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("reference", reference)
      .eq("status", "pending");
    if (updateError) {
      console.error("Could not mark failed landlord document payment intent.", {
        reference,
        error: updateError,
      });
    }
    throw error;
  }
}

export async function confirmLandlordDocumentPackage(reference: string) {
  if (!/^BOPA-LDC-[A-F0-9]{32}$/.test(reference)) {
    throw new AppError("DOCUMENT_PAYMENT_INVALID", "Payment could not be verified.", 402);
  }
  const supabase = createSupabaseAdminClient();
  const { data: intent, error: intentError } = await supabase
    .from("landlord_document_payment_intents")
    .select(
      "reference, landlord_id, product_type, expected_amount_kobo, credit_count, currency, status",
    )
    .eq("reference", reference)
    .maybeSingle<{
      reference: string;
      landlord_id: string;
      product_type: LandlordDocumentProduct;
      expected_amount_kobo: number;
      credit_count: number;
      currency: string;
      status: "pending" | "verified" | "failed";
    }>();
  if (intentError) throw intentError;
  if (!intent) {
    throw new AppError("DOCUMENT_PAYMENT_INVALID", "Payment could not be verified.", 402);
  }
  if (intent.status === "verified") return { granted: false, alreadyVerified: true };
  const config = PACKAGES[intent.product_type];
  const transaction = await verifyPaystackTransaction(reference);
  const metadata =
    transaction.metadata && typeof transaction.metadata === "object"
      ? (transaction.metadata as Record<string, unknown>)
      : {};
  if (
    intent.status !== "pending" ||
    intent.expected_amount_kobo !== config.amountKobo ||
    intent.credit_count !== config.credits ||
    transaction.status !== "success" ||
    transaction.reference !== intent.reference ||
    transaction.amount !== intent.expected_amount_kobo ||
    transaction.currency !== intent.currency ||
    metadata.product_type !== intent.product_type ||
    metadata.landlord_profile_id !== intent.landlord_id ||
    metadata.credits !== intent.credit_count
  ) {
    throw new AppError("DOCUMENT_PAYMENT_INVALID", "Payment could not be verified.", 402);
  }

  const { data: granted, error: grantError } = await supabase.rpc(
    "grant_landlord_document_package",
    {
      p_landlord_id: intent.landlord_id,
      p_product_type: intent.product_type,
      p_payment_reference: reference,
      p_amount_kobo: intent.expected_amount_kobo,
      p_credits: intent.credit_count,
    },
  );
  if (grantError) throw grantError;
  if (granted !== true) {
    throw new AppError(
      "DOCUMENT_PAYMENT_GRANT_FAILED",
      "Payment was verified, but credits could not be confirmed.",
      500,
    );
  }
  const { error: updateError } = await supabase
    .from("landlord_document_payment_intents")
    .update({ status: "verified", updated_at: new Date().toISOString() })
    .eq("reference", reference)
    .eq("status", "pending");
  if (updateError) throw updateError;
  return { granted: true, product: intent.product_type, credits: intent.credit_count };
}
