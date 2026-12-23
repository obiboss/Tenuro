"use client";

import { trackReceiptEvent } from "@/lib/receipt-funnel";
import { useRef, useState } from "react";
import { downloadPublicDocumentPdf } from "@/lib/public-document-download";
import { buildWaMeUrl } from "@/lib/whatsapp";

type GeneratedReceiptResultProps = {
  receipt: {
    receiptNumber: string;
    landlordFullName: string;
    tenantFullName: string;
    tenantPhoneNumber: string;
    propertyLabel: string;
    totalRentDue?: number;
    balanceOutstanding?: number;
    rentAmount: number;
    paymentDate: string;
    rentPeriodStart: string;
    rentPeriodEnd: string;
    paymentMethod: string;
    whatsappMessage: string;
    watermarkText: string;
    downloadUrl: string;
    receiptId: string;
    remainingReceipts: number;
  };
};

function formatMoney(amount: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

export function GeneratedReceiptResult({
  receipt,
}: GeneratedReceiptResultProps) {
  const [isDownloading, setIsDownloading] = useState(false);
  const downloadLock = useRef(false);
  const measured = useRef(false);
  const whatsappHref = buildWaMeUrl({
    phoneNumber: receipt.tenantPhoneNumber,
    message: receipt.whatsappMessage,
  });

  return (
    <div className="rounded-card border border-border-soft bg-white p-5 shadow-card md:p-6">
      <div className="flex flex-col gap-3 border-b border-border-soft pb-4 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-sm font-bold text-primary">Receipt generated</p>
          <h2 className="mt-1 break-all text-2xl font-black tracking-tight text-text-strong">
            {receipt.receiptNumber}
          </h2>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row md:flex-col lg:flex-row">
          <a
            href={receipt.downloadUrl}
            aria-disabled={isDownloading}
            onClick={(event) => {
              if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              if (downloadLock.current) return;
              downloadLock.current = true;
              setIsDownloading(true);
              void downloadPublicDocumentPdf({
                url: receipt.downloadUrl,
                fallbackFilename: `${receipt.receiptNumber}.pdf`,
                event: "ReceiptDownload",
                onVerifiedHandoff: () => {
                  if (!measured.current) {
                    measured.current = true;
                    trackReceiptEvent("receipt_pdf_ready");
                  }
                },
              }).finally(() => {
                downloadLock.current = false;
                setIsDownloading(false);
              });
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-button bg-primary px-5 py-2.5 text-center text-sm font-extrabold text-white shadow-soft transition hover:bg-primary-hover"
          >
            {isDownloading ? "Preparing PDF…" : "Download PDF"}
          </a>

          <a
            href={whatsappHref}
            onClick={() => {
              const downloadUrl = new URL(
                receipt.downloadUrl,
                window.location.origin,
              );
              void fetch(
                `/api/public-tools/receipt/${receipt.receiptId}/activity`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    token: downloadUrl.searchParams.get("token"),
                    action: "whatsapp_shared",
                  }),
                  keepalive: true,
                },
              );
            }}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center justify-center rounded-button bg-success px-5 py-2.5 text-center text-sm font-extrabold text-white shadow-soft transition hover:opacity-90"
          >
            Share on WhatsApp
          </a>
        </div>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <div className="rounded-button bg-background p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-text-muted">
            Landlord
          </p>
          <p className="mt-1 break-words font-black text-text-strong">
            {receipt.landlordFullName}
          </p>
        </div>

        <div className="rounded-button bg-background p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-text-muted">
            Tenant
          </p>
          <p className="mt-1 break-words font-black text-text-strong">
            {receipt.tenantFullName}
          </p>
        </div>

        <div className="rounded-button bg-background p-4 md:col-span-2">
          <p className="text-xs font-bold uppercase tracking-wide text-text-muted">
            Property
          </p>
          <p className="mt-1 break-words font-black text-text-strong">
            {receipt.propertyLabel}
          </p>
        </div>

        <div className="rounded-button bg-primary-soft p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-primary">
            Amount Paid
          </p>
          <p className="mt-1 break-words text-2xl font-black text-text-strong">
            {formatMoney(receipt.rentAmount)}
          </p>
        </div>

        {typeof receipt.balanceOutstanding === "number" ? (
          <div className="rounded-button bg-background p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-text-muted">
              Balance outstanding
            </p>
            <p className="mt-1 break-words text-xl font-black text-text-strong">
              {formatMoney(receipt.balanceOutstanding)}
            </p>
            <p className="mt-1 text-xs text-text-muted">
              {receipt.balanceOutstanding > 0
                ? "Part payment recorded"
                : "Paid in full"}
            </p>
          </div>
        ) : null}
        <div className="rounded-button bg-background p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-text-muted">
            Method
          </p>
          <p className="mt-1 break-words font-black text-text-strong">
            {receipt.paymentMethod}
          </p>
        </div>

        <div className="rounded-button bg-background p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-text-muted">
            Payment Date
          </p>
          <p className="mt-1 break-words font-black text-text-strong">
            {formatDate(receipt.paymentDate)}
          </p>
        </div>

        <div className="rounded-button bg-background p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-text-muted">
            Rent Period
          </p>
          <p className="mt-1 break-words font-black text-text-strong">
            {formatDate(receipt.rentPeriodStart)} -{" "}
            {formatDate(receipt.rentPeriodEnd)}
          </p>
        </div>
      </div>

      <p className="mt-5 border-t border-border-soft pt-4 text-xs font-semibold text-text-muted">
        {receipt.watermarkText}
      </p>
      <p className="mt-2 text-sm font-bold text-primary">
        {receipt.remainingReceipts} receipt
        {receipt.remainingReceipts === 1 ? "" : "s"} remaining
      </p>
    </div>
  );
}
