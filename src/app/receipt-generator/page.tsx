import type { Metadata } from "next";
import Link from "next/link";
import { BOPA_WHATSAPP_NUMBER } from "@/constants/bopa-contact";
import { buildWaMeUrl } from "@/lib/whatsapp";
import {
  ArrowDown,
  ArrowUpRight,
  FileDown,
  CalendarDays,
  ShieldCheck,
} from "lucide-react";
import { ReceiptGeneratorForm } from "@/components/public-tools/receipt-generator-form";
import { ReceiptDocumentPreview } from "@/components/public-tools/receipt-document-preview";
import { ReceiptStaticDownload } from "@/components/public-tools/receipt-static-downloads";
import { getFeaturedReceiptGeneratorLocations } from "@/lib/receipt-generator-locations";
const title = "House Rent Receipt in Nigeria: Free PDF Generator | BOPA";
const description =
  "Create a Nigerian house rent receipt, add payment details and rent dates, sign it, and download your first PDF free. No sign-up required.";
const image = {
  url: "https://boldverseproperty.com/images/receipt-generator-og.png",
  width: 1200,
  height: 630,
  alt: "Free House Rent Receipt Generator | Nigeria — BOPA fictional sample receipt",
};
export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "https://boldverseproperty.com/receipt-generator" },
  openGraph: {
    title,
    description,
    url: "https://boldverseproperty.com/receipt-generator",
    type: "website",
    images: [image],
  },
  twitter: { card: "summary_large_image", title, description, images: [image] },
};
const faqs = [
  [
    "Is my first receipt really free?",
    "Yes. Your first eligible receipt is free and carries the existing BOPA disclaimer. No sign-up is required to download it. Eligibility is checked using your existing identity details.",
  ],
  [
    "What happens when I use my free receipt?",
    "You can use the existing Receipts Pro option: 24 receipts for ₦2,500. Paid credits expire one month after payment. Buying is optional; the sample and blank template are always free.",
  ],
  [
    "Can I record a part payment?",
    "Yes. Enter the full rent due and the amount actually received. For ₦600,000 due and ₦400,000 received, the balance is ₦200,000. Do not issue a receipt for money you have not received.",
  ],
  [
    "Can I use this for shop rent?",
    "You can describe a shop or other rented unit in the property fields. Check the rules and terms that apply to your premises; a receipt records a payment and does not replace a tenancy agreement.",
  ],
  [
    "Does BOPA verify the payment?",
    "No. The landlord or authorised representative must confirm receipt of the money and check the details. A generated receipt does not mean BOPA received or verified the rent.",
  ],
];
export default function ReceiptGeneratorPage() {
  return (
    <main className="min-h-screen bg-background text-text-strong">
      <style>{`body:has(#create-receipt) a[aria-label="Need help? Chat with us on WhatsApp"] { display: none !important; }`}</style>
      <header className="border-b border-border-soft bg-white">
        <nav
          aria-label="Receipt generator navigation"
          className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-4 md:px-8"
        >
          <Link
            href="/"
            aria-label="BOPA home"
            className="flex items-center gap-2.5"
          >
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-2xl font-extrabold text-white">
              B
            </span>
            <span className="text-xl font-extrabold tracking-tight">
              BOPA
              <span className="block text-[10px] font-medium tracking-wide text-text-muted">
                BOLDVERSE PROPERTY
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-4 text-xs font-bold sm:text-sm">
            <Link
              href="/agreement-generator"
              className="hidden min-h-11 items-center text-text-muted sm:inline-flex"
            >
              Tenancy agreements
            </Link>
            <a
              href={buildWaMeUrl({
                phoneNumber: BOPA_WHATSAPP_NUMBER,
                message: "Hello BOPA, I need help with a receipt.",
              })}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center text-text-muted"
            >
              Help
            </a>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center gap-1 text-primary"
            >
              Sign in <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </nav>
      </header>
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <section className="grid items-center gap-9 py-10 md:py-14 lg:grid-cols-[1.12fr_.88fr] lg:gap-16">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[.22em] text-primary">
              A clear record. Peace of mind.
            </p>
            <h1 className="mt-4 max-w-2xl text-[2.6rem] font-extrabold leading-[1.1] tracking-[-.045em] sm:text-5xl lg:text-[3.7rem]">
              House Rent Receipt
              <br className="hidden sm:block" /> in Nigeria
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-text-muted sm:text-lg">
              Create a professional rent receipt for your tenant in minutes. Add
              your payment details, sign and download your first PDF free. No
              sign-up required.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href="#create-receipt"
                className="inline-flex min-h-13 items-center justify-center gap-3 rounded-button bg-primary px-6 py-3 text-sm font-extrabold text-white shadow-soft hover:bg-primary-hover"
              >
                Create free receipt <ArrowDown size={17} aria-hidden="true" />
              </a>
              <a
                href="#sample-receipt"
                className="inline-flex min-h-13 items-center justify-center rounded-button border border-border-soft bg-white px-6 py-3 text-sm font-bold hover:border-primary/40"
              >
                View sample receipt
              </a>
            </div>
            <ul className="mt-7 space-y-3 text-[13px] font-semibold text-text-muted">
              {[
                [FileDown, "PDF download"],
                [CalendarDays, "Automatic rent-period calculation"],
                [ShieldCheck, "No sign-up for your first free receipt"],
              ].map(([Icon, label]) => {
                const I = Icon as typeof FileDown;
                return (
                  <li key={String(label)} className="flex items-center gap-2.5">
                    <I size={17} className="text-primary" aria-hidden="true" />
                    {String(label)}
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="mx-auto hidden w-full max-w-[460px] md:block lg:pl-5">
            <ReceiptDocumentPreview compact />
            <p className="mt-3 text-center text-[10px] font-medium tracking-wide text-text-muted">
              FICTIONAL SAMPLE · NO RECORD CREATED · NO CREDIT USED
            </p>
          </div>
        </section>
        <section
          id="create-receipt"
          className="scroll-mt-6 border-t border-border-soft pt-8"
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.2em] text-primary">
                Your receipt workspace
              </p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
                Create a house rent receipt
              </h2>
              <p className="mt-2 text-sm text-text-muted">
                Four short sections. Check your details before generating.
              </p>
            </div>
            <p className="text-xs text-text-muted">
              Your details stay in this form while you edit.
            </p>
          </div>
          <ReceiptGeneratorForm sourcePath="/receipt-generator" enhanced />
        </section>
        <section
          className="grid gap-8 border-y border-border-soft py-10 lg:grid-cols-2 lg:gap-14"
          id="sample-receipt"
        >
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
              See what you’re creating
            </p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight">
              House rent receipt sample
            </h2>
            <p className="mb-5 mt-4 max-w-lg text-sm leading-7 text-text-muted">
              A worked example using fictional details: ₦400,000 received
              against ₦600,000 rent due. The ₦200,000 outstanding balance stays
              visible. This sample is not proof of payment.
            </p>
            <ReceiptStaticDownload kind="sample" />
            <h2 className="mt-9 text-2xl font-extrabold tracking-tight">
              Download a blank rent receipt template
            </h2>
            <p className="mb-5 mt-4 text-sm leading-7 text-text-muted">
              Prefer to write by hand? Print the clean A4 template and fill in
              both parties’ details, the property, amount received, dates and
              signature. These static examples need no account and use no
              credits.
            </p>
            <ReceiptStaticDownload kind="template" />
          </div>
          <div className="mx-auto w-full max-w-[470px]">
            <ReceiptDocumentPreview />
          </div>
        </section>
        <section className="grid gap-10 py-10 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">
              How to fill in your rent receipt
            </h2>
            <ol className="mt-5 space-y-4 text-sm leading-7 text-text-muted">
              <li>
                <strong className="text-text-strong">
                  1. Identify the people and property.
                </strong>{" "}
                Enter the landlord and tenant names, phone numbers and separate
                addresses. Only select the rented property as the tenant’s
                address if that is true.
              </li>
              <li>
                <strong className="text-text-strong">
                  2. Record what actually changed hands.
                </strong>{" "}
                For full payment, rent due and amount received are the same. For
                part payment, enter the smaller amount actually received; BOPA
                calculates the outstanding balance.
              </li>
              <li>
                <strong className="text-text-strong">
                  3. Check the dates.
                </strong>{" "}
                Date paid is when you received the money. Rent starts on is the
                first covered day. The calculated end date is the day before the
                next period begins. Check the duration against the tenancy and
                applicable law.
              </li>
              <li>
                <strong className="text-text-strong">
                  4. Review, sign and download.
                </strong>{" "}
                Check the preview, add an optional landlord signature and create
                your receipt. Download the PDF or share it using the existing
                WhatsApp action.
              </li>
            </ol>
            <p className="mt-5 text-sm leading-7 text-text-muted">
              For a fuller worked guide, read{" "}
              <Link
                className="font-bold text-primary underline"
                href="/blog/how-to-write-rent-receipt-in-nigeria"
              >
                how to write a rent receipt in Nigeria
              </Link>
              .
            </p>
          </div>
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">
              What information should a rent receipt include?
            </h2>
            <p className="mt-5 text-sm leading-7 text-text-muted">
              Record the payment date, both parties’ names and addresses, a
              clear description and location of the premises, the amount
              received and the period covered. Add the payment method, reference
              if available, balance and landlord’s signature to make the record
              easier to check.
            </p>
            <p className="mt-4 text-sm leading-7 text-text-muted">
              Section 5 of the{" "}
              <a
                className="font-semibold text-primary underline"
                href="https://lagosstatemoj.org/wp-content/uploads/2020/12/Tenancy-Law-2011.pdf"
                target="_blank"
                rel="noreferrer"
              >
                Lagos Tenancy Law 2011
              </a>{" "}
              specifies receipt details where that law applies. Coverage and
              requirements vary; this tool does not promise nationwide legal
              compliance. See our{" "}
              <Link
                className="font-bold text-primary underline"
                href="/blog/rent-receipt-requirements-in-nigeria"
              >
                receipt requirements guide
              </Link>
              .
            </p>
            <h3 className="mt-6 text-lg font-extrabold">
              A bank alert is not the same as a receipt
            </h3>
            <p className="mt-3 text-sm leading-7 text-text-muted">
              An alert can show that a transfer occurred, but may not identify
              the tenancy, covered dates or balance. A receipt records what the
              landlord acknowledges receiving for that property and period. Keep
              the transfer evidence too. Read about{" "}
              <Link
                className="font-bold text-primary underline"
                href="/blog/proof-of-rent-payment-in-nigeria"
              >
                proof of rent payment
              </Link>
              .
            </p>
          </div>
        </section>
        <section className="border-t border-border-soft py-10">
          <h2 className="text-2xl font-extrabold tracking-tight">
            Frequently asked questions
          </h2>
          <div className="mt-5 divide-y divide-border-soft">
            {faqs.map(([question, answer]) => (
              <details key={question} className="group py-5">
                <summary className="min-h-8 cursor-pointer text-base font-bold">
                  {question}
                </summary>
                <p className="mt-3 max-w-3xl text-sm leading-7 text-text-muted">
                  {answer}
                </p>
              </details>
            ))}
          </div>
        </section>
        <nav
          aria-label="Location receipt guides"
          className="border-t border-border-soft py-8"
        >
          <p className="text-xs font-bold uppercase tracking-widest text-text-muted">
            Local receipt guidance
          </p>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-3 text-sm font-semibold text-primary">
            {getFeaturedReceiptGeneratorLocations().map((location) => (
              <Link
                key={location.slug}
                href={`/receipt-generator/${location.slug}`}
              >
                {location.label}
              </Link>
            ))}
          </div>
        </nav>
      </div>
    </main>
  );
}
