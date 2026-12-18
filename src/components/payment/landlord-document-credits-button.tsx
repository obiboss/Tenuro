"use client";

import { useEffect, useState } from "react";

type Product = "receipt" | "tenancy_agreement";
type CreditSummary = {
  freeRemaining: number;
  paidRemaining: number;
  paidExpiresAt: string | null;
  package: { amountNaira: number; credits: number };
};

const labels: Record<Product, string> = {
  receipt: "receipt",
  tenancy_agreement: "tenancy agreement PDF",
};

export function LandlordDocumentCreditsButton({
  product,
}: {
  product: Product;
}) {
  const [summary, setSummary] = useState<CreditSummary | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetch(
      `/api/landlord/document-credits/initialize?product=${product}`,
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (response) => {
        const result = (await response.json()) as
          | CreditSummary
          | { message?: string };
        if (!response.ok) {
          throw new Error(
            "message" in result
              ? result.message
              : "Credit balance could not be checked.",
          );
        }
        setSummary(result as CreditSummary);
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setMessage(
            error instanceof Error
              ? error.message
              : "Credit balance could not be checked.",
          );
        }
      });
    return () => controller.abort();
  }, [product]);

  async function purchase() {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/landlord/document-credits/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product, email }),
        cache: "no-store",
      });
      const result = (await response.json()) as {
        authorization_url?: string;
        message?: string;
      };
      if (!response.ok || !result.authorization_url) {
        throw new Error(result.message ?? "Payment could not be started.");
      }
      window.location.assign(result.authorization_url);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Payment could not be started.",
      );
      setPending(false);
    }
  }

  const productLabel = labels[product];
  const packageDetails = summary?.package;
  return (
    <div id={product === "receipt" ? "receipt-credits" : "agreement-credits"} className="rounded-card border border-border-soft bg-white p-4">
      {summary ? (
        <p className="text-sm font-semibold leading-6 text-text-muted">
          {summary.freeRemaining} free {productLabel}{summary.freeRemaining === 1 ? "" : "s"} ·{" "}
          {summary.paidRemaining} paid credit{summary.paidRemaining === 1 ? "" : "s"} available
          {summary.paidRemaining > 0 && summary.paidExpiresAt
            ? ` · paid credits expire ${new Intl.DateTimeFormat("en-NG", { dateStyle: "medium" }).format(new Date(summary.paidExpiresAt))}`
            : ""}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => void purchase()}
        disabled={pending || !email.trim()}
        className="mt-3 inline-flex min-h-11 items-center justify-center rounded-button bg-primary px-4 py-2.5 text-sm font-extrabold text-white shadow-soft transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending
          ? "Opening secure checkout…"
          : !email.trim()
            ? "Enter email to continue"
          : `Buy ${packageDetails?.credits ?? (product === "receipt" ? 10 : 5)} ${productLabel} credits · ₦${(packageDetails?.amountNaira ?? (product === "receipt" ? 5_000 : 20_000)).toLocaleString("en-NG")}`}
      </button>
      <label className="mt-3 block text-sm font-bold text-text-strong">
        Payment receipt email
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          placeholder="you@example.com"
          required
          className="mt-2 min-h-11 w-full rounded-button border border-border-soft bg-white px-3 py-2 text-sm font-normal text-text-strong outline-none focus:border-primary focus:ring-2 focus:ring-primary-soft"
        />
      </label>
      <p className="mt-2 text-xs leading-5 text-text-muted">
        Credits are valid for one month from verified payment and are issued only after Paystack verification.
      </p>
      {message ? (
        <p role="alert" className="mt-2 text-sm font-semibold text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
