import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  FileText,
  House,
  Landmark,
  ReceiptText,
  ShieldCheck,
  Users,
} from "lucide-react";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import {
  MarketingFooter,
  MarketingSupportStyle,
} from "@/components/marketing/marketing-shell";
import styles from "@/components/marketing/marketing.module.css";

const title = "BOPA | Property Records, Rent Receipts & Tenancy Agreements";
const description =
  "Keep property records, rent payments and documents organised with BOPA. Create your first rent receipt and tenancy agreement free, or explore workspaces for landlords, property managers and developers.";
export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "https://boldverseproperty.com" },
  openGraph: {
    title,
    description,
    url: "https://boldverseproperty.com",
    type: "website",
  },
  twitter: { card: "summary", title, description },
};

function PropertyPaperwork() {
  return (
    <div
      className={styles.homeArt}
      role="img"
      aria-label="Illustrative rent receipt and tenancy agreement with fictional sample details"
    >
      <span className={styles.artLabel}>
        THE PAPERWORK BEHIND EVERY PROPERTY
      </span>
      <div className={styles.agreementPaper}>
        <div className={styles.paperBrand}>
          BOPA<span>SAMPLE</span>
        </div>
        <p className={styles.paperTitle}>Tenancy agreement</p>
        <p className={styles.paperCaption}>
          A clear record between
          <br />
          landlord and tenant.
        </p>
        <div className={styles.paperLine} />
        <div className={styles.paperLine} />
        <div className={styles.paperLineShort} />
        <div className={styles.paperSignature}>Landlord &amp; Tenant</div>
      </div>
      <div className={styles.receiptPaper}>
        <div className={styles.paperBrand}>
          BOPA<span>SAMPLE</span>
        </div>
        <p className={styles.paperTitle}>Rent receipt</p>
        <p className={styles.paperCaption}>
          Sample Court, Lagos
          <br />
          January 2026
        </p>
        <p className={styles.paperAmountLabel}>AMOUNT RECEIVED</p>
        <p className={styles.paperAmount}>₦900,000</p>
        <span className={styles.paperPaid}>
          <Check size={11} aria-hidden="true" />
          Payment recorded
        </span>
      </div>
      <div className={styles.artFootnote}>
        <span>Illustrative documents · Fictional details</span>
        <ShieldCheck size={17} aria-hidden="true" />
      </div>
    </div>
  );
}
const products = [
  {
    id: "landlords",
    title: "Landlords",
    description:
      "Keep tenants, rent payments, receipts and tenancy agreements connected to your properties.",
    href: "/register",
    cta: "Create a landlord account",
    icon: House,
    rows: [
      {
        initials: "P",
        title: "Your property",
        detail: "Tenants and rent records",
      },
      {
        initials: "R",
        title: "Payment history",
        detail: "Receipts in one place",
      },
    ],
  },
  {
    id: "property-managers",
    title: "Property Managers",
    description:
      "Bring landlord accounts, your management fees, repairs and remittances into one company workspace.",
    href: "/managers",
    cta: "Explore BOPA Manager",
    icon: Building2,
    rows: [
      {
        initials: "L",
        title: "Landlord accounts",
        detail: "Separate records for each owner",
      },
      {
        initials: "S",
        title: "Landlord reporting",
        detail: "A clearer money trail",
      },
    ],
  },
  {
    id: "developers",
    title: "Developers",
    description:
      "Organise estates, plots, buyers, instalments and allocation documents from enquiry to handover.",
    href: "/developers",
    cta: "Explore BOPA Developer",
    icon: Landmark,
    rows: [
      {
        initials: "E",
        title: "Estate & plot records",
        detail: "Availability kept in view",
      },
      {
        initials: "B",
        title: "Buyer payments",
        detail: "Instalments and documents",
      },
    ],
  },
];
export default function HomePage() {
  return (
    <div className={styles.page} data-bopa-marketing="home">
      <MarketingSupportStyle />
      <MarketingHeader />
      <main>
        <section className={`${styles.container} ${styles.homeHero}`}>
          <div>
            <p className={styles.eyebrow}>
              <span />
              PROPERTY RECORDS. PROPERLY KEPT.
            </p>
            <h1>
              Manage your properties. Keep every payment and document organized.
            </h1>
            <p className={styles.heroDescription}>
              Receipts, tenancy agreements, rent records and property
              paperwork—kept together, easy to find.
            </p>
            <div id="free-tools" className={styles.toolActions}>
              <Link href="/receipt-generator">
                <ReceiptText size={21} aria-hidden="true" />
                <span>
                  <strong>Create a Rent Receipt</strong>
                  <small>Your first receipt is free</small>
                </span>
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
              <Link href="/agreement-generator">
                <FileText size={21} aria-hidden="true" />
                <span>
                  <strong>Create a Tenancy Agreement</strong>
                  <small>Your first agreement is free</small>
                </span>
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <p className={styles.freeNote}>
              <Check size={14} aria-hidden="true" />
              First of each free. No sign-up to get started.
            </p>
          </div>
          <PropertyPaperwork />
        </section>
        <section className={styles.productSection}>
          <div className={styles.container}>
            <div className={styles.sectionHeading}>
              <p className={styles.eyebrow}>
                YOUR PROPERTIES. YOUR WAY OF WORKING.
              </p>
              <h2>
                The right workspace
                <br />
                for the work you do.
              </h2>
              <p>
                Start with the records that matter to you, whether you own
                rental property, manage it for others or develop estates.
              </p>
            </div>
            <div className={styles.products}>
              {products.map((product) => (
                <article
                  key={product.id}
                  id={product.id}
                  className={styles.productCard}
                >
                  <div className={styles.productVisual} aria-hidden="true">
                    <product.icon size={27} />
                    {product.rows.map((row) => (
                      <div key={row.title} className={styles.miniRow}>
                        <span>{row.initials}</span>
                        <p>
                          <strong>{row.title}</strong>
                          {row.detail}
                        </p>
                        <Check size={12} />
                      </div>
                    ))}
                  </div>
                  <div className={styles.productBody}>
                    <h3>{product.title}</h3>
                    <p>{product.description}</p>
                    <Link className={styles.textLink} href={product.href}>
                      {product.cta}
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className={`${styles.container} ${styles.homeClosing}`}>
          <div>
            <p className={styles.eyebrow}>
              <Users size={14} aria-hidden="true" />
              WHEN YOU ARE READY FOR MORE
            </p>
            <h2>
              One document today.
              <br />A workspace for the everyday.
            </h2>
            <p>
              Use a free tool for the task in front of you. Create an account
              when you are ready to manage your ongoing property records.
            </p>
          </div>
          <Link className={styles.primaryButton} href="/register">
            Create a landlord account
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
