"use client";
import { Download } from "lucide-react";
import { trackReceiptEvent } from "@/lib/receipt-funnel";
export function ReceiptStaticDownload({
  kind,
}: {
  kind: "sample" | "template";
}) {
  return (
    <a
      href={`/downloads/bopa-house-rent-receipt-${kind}.pdf`}
      download
      onClick={() =>
        trackReceiptEvent(
          kind === "sample" ? "receipt_sample_click" : "receipt_template_click",
        )
      }
      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-button border border-primary/25 bg-white px-5 py-3 text-sm font-bold text-primary transition hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    >
      <Download size={17} aria-hidden="true" />
      Download {kind === "sample" ? "sample receipt" : "blank template"} (PDF)
    </a>
  );
}
