import Link from "next/link";
import { ArrowRight, ArrowUpRight, CalendarDays } from "lucide-react";
import styles from "./manager-cta-group.module.css";
import { ManagerCtaMotion } from "./manager-cta-motion";

export function ManagerCtaGroup() {
  return (
    <ManagerCtaMotion>
      <Link className={`${styles.button} ${styles.trial}`} href="/manager/register">
        <span>Start 2 months free</span>
        <ArrowRight size={18} aria-hidden="true" />
      </Link>
      <Link className={`${styles.button} ${styles.demo}`} href="/contact?workspace=manager">
        <CalendarDays className={styles.calendar} size={18} aria-hidden="true" />
        <span>Book a Free Demo</span>
        <ArrowUpRight size={18} aria-hidden="true" />
      </Link>
    </ManagerCtaMotion>
  );
}
