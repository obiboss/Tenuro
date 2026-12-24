import { ArrowDownToLine, ArrowUpRight, Check, FileText } from "lucide-react";
import sample from "@/content/manager-statement-sample.json";
import styles from "./marketing.module.css";

export const managerSamplePdf =
  "/downloads/bopa-manager-landlord-statement-sample.pdf";
const money = (amount: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(amount);
export function ManagerStatementSample() {
  const rows = [
    { label: "Opening held balance", amount: sample.opening, sign: "" },
    { label: "Rent collected", amount: sample.rentCollected, sign: "+" },
    { label: "Management fees", amount: sample.managementFees, sign: "−" },
    { label: "Paid repairs", amount: sample.paidRepairs, sign: "−" },
    {
      label: "Completed remittances",
      amount: sample.completedRemittances,
      sign: "−",
    },
  ];
  return (
    <div className={styles.statementScene} id="sample-statement">
      <div className={styles.statementCard}>
        <div className={styles.statementTop}>
          <span className={styles.documentIcon}>
            <FileText size={22} aria-hidden="true" />
          </span>
          <span className={styles.sampleTag}>Fictional example</span>
        </div>
        <p className={styles.statementIssuer}>{sample.company}</p>
        <div className={styles.statementHeading}>
          <p>LANDLORD STATEMENT</p>
          <h2>{sample.landlord}</h2>
          <span>
            {sample.property} <span aria-hidden="true">·</span> {sample.period}
          </span>
        </div>
        <dl className={styles.statementRows}>
          {rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>
                <span className={styles.mathSign}>{row.sign}</span>
                {money(row.amount)}
              </dd>
            </div>
          ))}
        </dl>
        <div className={styles.statementClosing}>
          <span>
            Closing held balance<small>Money held for this landlord</small>
          </span>
          <strong>{money(sample.closing)}</strong>
        </div>
        <div className={styles.statementSeparate}>
          <span>Separate from rent held</span>
          <p>
            Tenant arrears <strong>{money(sample.tenantArrears)}</strong>
          </p>
          <p>
            Deposits <strong>{money(sample.deposits)}</strong>
          </p>
        </div>
        <div className={styles.sampleDownload}>
          <a href={managerSamplePdf} download>
            <ArrowDownToLine size={16} aria-hidden="true" />
            Download sample PDF
            <ArrowUpRight size={14} aria-hidden="true" />
          </a>
          <p>Illustrative sample. Fictional records. No sign-up.</p>
          <p className={styles.samplePowered}>Powered by BOPA</p>
        </div>
      </div>
      <div className={styles.sampleAnnotation}>
        <Check size={15} aria-hidden="true" />
        <span>Every movement, clearly accounted for.</span>
      </div>
    </div>
  );
}
