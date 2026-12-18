"use client";

import { useRef, useState } from "react";

type PublicDocumentPaymentButtonProps = {
  product: "receipt" | "tenancy_agreement";
  formId: string;
  identity?: {
    landlordFullName: string;
    landlordPhoneNumber: string;
    propertyAddress: string;
  };
  label?: string;
  onOpen?: () => void;
  onPaymentVerified?: () => void;
};

type PaystackWindow = Window & {
  PaystackPop?: {
    setup(config: {
      key: string;
      accessCode: string;
      onSuccess: (transaction: { reference: string }) => void;
    }): { openIframe(): void };
  };
};

export function PublicDocumentPaymentButton(
  props: PublicDocumentPaymentButtonProps,
) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [paymentEmail, setPaymentEmail] = useState("");
  const initializationInFlight = useRef(false);
  const isReceipt = props.product === "receipt";

  async function startPayment() {
    if (initializationInFlight.current) {
      return;
    }

    initializationInFlight.current = true;
    setPending(true);
    setMessage("");

    try {
      const form = document.getElementById(props.formId);
      if (!(form instanceof HTMLFormElement)) {
        throw new Error("Payment form is unavailable.");
      }

      const formData = new FormData(form);
      if (!paymentEmail.trim()) {
        throw new Error("Enter an email address to continue with payment.");
      }

      const response = await fetch("/api/public-tools/payment/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product: props.product,
          email: paymentEmail.trim(),
          landlordFullName:
            props.identity?.landlordFullName ??
            formData.get("landlordFullName"),
          landlordPhoneNumber:
            props.identity?.landlordPhoneNumber ??
            formData.get("landlordPhoneNumber"),
          propertyAddress:
            props.identity?.propertyAddress ?? formData.get("propertyAddress"),
        }),
      });
      const rawResponse = await response.text();
      console.info("[PUBLIC_PAYMENT_RESPONSE]", {
        status: response.status,
        contentType: response.headers.get("content-type"),
        requestId: response.headers.get("x-request-id"),
        raw: rawResponse,
      });
      const initialized = (
        rawResponse.trim() ? JSON.parse(rawResponse) : null
      ) as {
        authorization_url?: string;
        access_code?: string;
        message?: string;
        requestId?: string;
      } | null;

      if (!response.ok || !initialized?.access_code) {
        throw new Error(
          initialized?.message ?? "Payment could not be started.",
        );
      }

      const paystack = window as PaystackWindow;
      const publicKey = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY;
      if (!publicKey || !paystack.PaystackPop) {
        if (!initialized.authorization_url) {
          throw new Error("Paystack did not return an authorization URL.");
        }
        window.location.assign(initialized.authorization_url);
        return;
      }

      paystack.PaystackPop.setup({
        key: publicKey,
        accessCode: initialized.access_code,
        onSuccess: async ({ reference }) => {
          const verifyResponse = await fetch(
            `/api/public-tools/payment/verify?product=${encodeURIComponent(props.product)}&reference=${encodeURIComponent(reference)}`,
          );
          if (!verifyResponse.ok) {
            setMessage(
              "Your payment may already have gone through. Please check back shortly before trying again.",
            );
            return;
          }
          props.onPaymentVerified?.();
          setIsOpen(false);
          setMessage("Payment verified. Your document credits are ready.");
        },
      }).openIframe();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Payment could not be started.",
      );
    } finally {
      initializationInFlight.current = false;
      setPending(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => {
          props.onOpen?.();
          setMessage("");
          const form = document.getElementById(props.formId);
          if (form instanceof HTMLFormElement) {
            const formEmail = new FormData(form).get("landlordEmail");
            if (typeof formEmail === "string") {
              setPaymentEmail(formEmail.trim());
            }
          }
          setIsOpen(true);
        }}
        className="min-h-11 w-full rounded-button bg-primary px-5 py-3 text-sm font-extrabold text-white shadow-soft transition hover:bg-primary-hover"
      >
        {props.label ??
          (isReceipt ? "Get 24 more receipts" : "Get 3 more agreements")}
      </button>

      {message ? (
        <p className="mt-3 text-sm font-semibold leading-6 text-warning">
          {message}
        </p>
      ) : null}

      {isOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !pending) {
              setIsOpen(false);
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-card bg-white p-6 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="public-document-payment-title"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-primary">
                  BOPA public tool
                </p>
                <h2
                  id="public-document-payment-title"
                  className="mt-1 text-2xl font-black tracking-tight text-text-strong"
                >
                  {isReceipt
                    ? "Get 24 more receipts"
                    : "Get 3 more tenancy agreements"}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close payment details"
                onClick={() => setIsOpen(false)}
                disabled={pending}
                className="text-2xl font-bold leading-none text-text-muted hover:text-text-strong"
              >
                ×
              </button>
            </div>

            <div className="mt-6 rounded-button bg-primary-soft p-4">
              <p className="text-sm font-bold text-primary">Package includes</p>
              <p className="mt-2 text-base font-black text-text-strong">
                {isReceipt
                  ? "24 additional successful receipt generations"
                  : "3 additional successful tenancy agreement generations"}
              </p>
              <p className="mt-3 text-2xl font-black text-text-strong">
                {isReceipt ? "₦2,500" : "₦10,000"}
              </p>
            </div>

            <label className="mt-5 block text-sm font-bold text-text-strong">
              Email for payment receipt
              <input
                type="email"
                value={paymentEmail}
                onChange={(event) => setPaymentEmail(event.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="mt-2 min-h-12 w-full rounded-button border border-border-soft bg-white px-4 py-3 text-base font-normal text-text-strong outline-none focus:border-primary focus:ring-2 focus:ring-primary-soft"
                required
              />
            </label>

            <p className="mt-4 text-sm leading-6 text-text-muted">
              Payment is processed securely by Paystack. Your credits are added
              after the payment is verified and expire one month after
              verification.
            </p>

            <button
              type="button"
              onClick={startPayment}
              disabled={pending}
              className="mt-6 min-h-12 w-full rounded-button bg-primary px-5 py-3 text-sm font-extrabold text-white shadow-soft transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? "Opening Paystack..." : "Buy now"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
