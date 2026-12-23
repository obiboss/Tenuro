export const RECEIPT_FUNNEL_EVENT = "bopa:receipt-funnel";
export const RECEIPT_EVENTS = [
  "receipt_page_view",
  "receipt_generate_attempt",
  "receipt_created",
  "receipt_pdf_ready",
  "receipt_template_click",
  "receipt_sample_click",
  "receipt_generation_blocked",
] as const;
export type ReceiptEvent = (typeof RECEIPT_EVENTS)[number];
export type ReceiptFailure = "validation" | "quota" | "generation";
// Fixed values only. Never accept arbitrary labels, URLs, IDs or form values.
export function trackReceiptEvent(name: ReceiptEvent, reason?: ReceiptFailure) {
  if (
    typeof window === "undefined" ||
    window.location.pathname !== "/receipt-generator"
  )
    return;
  try {
    window.dispatchEvent(
      new CustomEvent(RECEIPT_FUNNEL_EVENT, { detail: { name, reason } }),
    );
  } catch {
    // Optional measurement must never turn a successful receipt into an error.
  }
}

export function trackReceiptGenerationOutcome(result: {
  ok: boolean;
  receipt?: unknown;
  paymentRequired?: boolean;
  fieldErrors?: Record<string, string[]>;
}) {
  if (result.ok && result.receipt) trackReceiptEvent("receipt_created");
  else
    trackReceiptEvent(
      "receipt_generation_blocked",
      result.paymentRequired
        ? "quota"
        : result.fieldErrors
          ? "validation"
          : "generation",
    );
}
