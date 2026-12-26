import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  FolderPlus,
  ListChecks,
  Send,
} from "lucide-react";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import {
  MarketingFooter,
  MarketingSupportStyle,
} from "@/components/marketing/marketing-shell";
import { ManagerStatementSample } from "@/components/marketing/manager-statement-sample";
import {
  BUSINESS_SUBSCRIPTION_ANNUAL_SAVING_NAIRA,
  BUSINESS_SUBSCRIPTION_PRICES,
  BUSINESS_SUBSCRIPTION_TRIAL_MONTHS,
} from "@/constants/business-subscription";
import { MANAGER_STARTER_PLAN } from "@/constants/manager-subscription";
import styles from "@/components/marketing/marketing.module.css";

const title =
  "Property Management Software for Landlord Reporting | BOPA Manager";
const description =
  "Track rent collected, management fees, expenses and remittances for every landlord. Explore BOPA Manager, view a fictional statement sample and start with two months free.";
export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "https://boldverseproperty.com/managers" },
  openGraph: {
    title,
    description,
    url: "https://boldverseproperty.com/managers",
    type: "website",
  },
  twitter: { card: "summary", title, description },
};
const contact = "/contact?workspace=manager";
const money = (amount: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(amount);
const workflow = [
  {
    number: "01",
    title: "Start with one landlord",
    description:
      "Add their property, units and tenants. Keep the ownership clear from the beginning.",
    icon: FolderPlus,
  },
  {
    number: "02",
    title: "Keep the money trail",
    description:
      "Record rent received, your agreed fee, paid repairs and money sent to the landlord.",
    icon: ListChecks,
  },
  {
    number: "03",
    title: "Close the period clearly",
    description:
      "Review the figures, prepare a statement and give your landlord an account they can follow.",
    icon: Send,
  },
];

export default function ManagersLandingPage() {
  return (
    <div className={styles.page} data-bopa-marketing="manager">
      <MarketingSupportStyle />
      <MarketingHeader manager />
      <main>
        <section className={`${styles.container} ${styles.managerHero}`}>
          <div className={styles.managerHeroCopy}>
            <p className={styles.eyebrow}>
              <span />
              BOPA FOR PROPERTY MANAGERS
            </p>
            <h1>Know exactly how much you owe every landlord.</h1>
            <p className={styles.heroDescription}>
              Track rent collected, calculate your management fees, record
              expenses and remittances, and send each landlord a clear statement
              from one place.
            </p>
            <div className={styles.heroButtons}>
              <Link className={styles.primaryButton} href="/manager/register">
                Start 2 months free
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <Link className={styles.secondaryButton} href={contact}>
                Book a Free Demo
                <ArrowUpRight size={18} aria-hidden="true" />
              </Link>
            </div>
            <p className={styles.heroFootnote}>
              No payment to begin.<span aria-hidden="true">·</span>
              <a href="#sample-statement">
                View sample landlord statement
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </p>
          </div>
          <ManagerStatementSample />
        </section>
        <section
          className={styles.managerValueBand}
          aria-label="Clearer landlord reporting"
        >
          <div className={styles.container}>
            <p>
              From rent received
              <br />
              <strong>to an answer you can explain.</strong>
            </p>
            <ul>
              <li>
                <Check size={18} aria-hidden="true" />
                Collections tied to each landlord
              </li>
              <li>
                <Check size={18} aria-hidden="true" />
                Agreed fees kept in view
              </li>
              <li>
                <Check size={18} aria-hidden="true" />
                Remittances with a clear trail
              </li>
            </ul>
          </div>
        </section>
        <section className={`${styles.container} ${styles.section}`}>
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>A PRACTICAL PLACE TO START</p>
            <h2>
              Your first landlord.
              <br />
              One complete picture.
            </h2>
            <p>
              You do not need to organise your entire portfolio in a day. Start
              with one landlord and build a reliable routine.
            </p>
          </div>
          <div className={styles.workflow}>
            {workflow.map((step) => (
              <article key={step.number}>
                <div className={styles.workflowTop}>
                  <span>{step.number}</span>
                  <step.icon size={24} aria-hidden="true" />
                </div>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            ))}
          </div>
        </section>
        <section className={`${styles.container} ${styles.teamSection}`}>
          <div
            className={styles.teamVisual}
            aria-label="Illustrative team access"
          >
            <span className={styles.visualLabel}>ONE COMPANY WORKSPACE</span>
            <div>
              <span className={styles.avatar}>PM</span>
              <p>
                <strong>Property manager</strong>
                <small>Landlords, properties and reporting</small>
              </p>
              <Check size={16} aria-hidden="true" />
            </div>
            <div>
              <span className={`${styles.avatar} ${styles.avatarTeal}`}>
                AC
              </span>
              <p>
                <strong>Accountant</strong>
                <small>Payment and remittance records</small>
              </p>
              <Check size={16} aria-hidden="true" />
            </div>
            <p className={styles.teamCaption}>
              Illustrative roles · Controlled staff access
            </p>
          </div>
          <div className={styles.teamCopy}>
            <p className={styles.eyebrow}>BUILT FOR YOUR DAILY WORK</p>
            <h2>
              Keep the records together.
              <br />
              Keep your team accountable.
            </h2>
            <p>
              Give your team a shared place for landlord instructions, tenant
              records, repair updates and payment history—with access suited to
              each person’s role.
            </p>
            <Link className={styles.textLink} href={contact}>
              See how BOPA fits your company
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </section>
        <section
          className={`${styles.container} ${styles.pricingSection}`}
          aria-labelledby="manager-pricing"
        >
          <div>
            <p className={styles.eyebrow}>STRAIGHTFORWARD COMPANY PRICING</p>
            <h2 id="manager-pricing">
              Start with {BUSINESS_SUBSCRIPTION_TRIAL_MONTHS} months free.
            </h2>
            <p>
              Try the company workspace before choosing a paid plan.
              One subscription covers the owner and authorised staff.
            </p>
            <div className={styles.heroButtons}>
              <Link className={styles.primaryButton} href="/manager/register">
                Start 2 months free
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <Link className={styles.secondaryButton} href={contact}>
                Book a Free Demo
                <ArrowUpRight size={18} aria-hidden="true" />
              </Link>
            </div>
          </div>
          <div className={styles.priceOptions}>
            <article>
              <span>Starter · Coming soon · Up to {MANAGER_STARTER_PLAN.unitLimit} units</span>
              <p>
                <strong>{money(MANAGER_STARTER_PLAN.amountNaira)}</strong>
                <small>/ month</small>
              </p>
              <span>Checkout is not available yet. Start with 2 months free.</span>
            </article>
            <article>
              <span>Premium · For larger firms</span>
              <p>
                <strong>{money(BUSINESS_SUBSCRIPTION_PRICES.monthly.amountNaira)}</strong>
                <small>/ month</small>
              </p>
              <span>
                Or {money(BUSINESS_SUBSCRIPTION_PRICES.annual.amountNaira)} / year.
                Save {" "}{money(BUSINESS_SUBSCRIPTION_ANNUAL_SAVING_NAIRA)} a year.
              </span>
            </article>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
