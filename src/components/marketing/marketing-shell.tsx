import Link from "next/link";
import { ArrowUpRight, MessageCircle } from "lucide-react";
import { BOPA_WHATSAPP_NUMBER } from "@/constants/bopa-contact";
import { buildWaMeUrl } from "@/lib/whatsapp";
import styles from "./marketing.module.css";

export function MarketingBrand() {
  return (
    <Link href="/" className={styles.brand} aria-label="BOPA home">
      <span className={styles.brandMark}>B</span>
      <span>
        <strong>BOPA</strong>
        <small>Boldverse Property</small>
      </span>
    </Link>
  );
}
export function MarketingSupportStyle() {
  return (
    <style>{`body:has([data-bopa-marketing]) a[aria-label="Need help? Chat with us on WhatsApp"] { display: none !important; }`}</style>
  );
}
export function MarketingFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerTop}>
        <div>
          <MarketingBrand />
          <p>Property records, properly kept.</p>
        </div>
        <nav aria-label="More from BOPA" className={styles.footerLinks}>
          <Link href="/agent/register">
            For agents <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
          <Link href="/blog">Blog</Link>
          <Link href="/contact">Contact us</Link>
        </nav>
        <a
          className={styles.supportLink}
          href={buildWaMeUrl({
            phoneNumber: BOPA_WHATSAPP_NUMBER,
            message: "Hello BOPA, I would like some help.",
          })}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle size={19} aria-hidden="true" />
          <span>
            <small>Need a hand?</small>Chat with BOPA
          </span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </a>
      </div>
      <div className={styles.footerBottom}>
        <p>© {new Date().getFullYear()} Boldverse Services</p>
        <div>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/refund-policy">Refund policy</Link>
        </div>
      </div>
    </footer>
  );
}
