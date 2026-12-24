"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { LoginRoleSelectionModal } from "@/components/landing/login-role-selection-modal";
import { MarketingBrand } from "./marketing-shell";
import styles from "./marketing.module.css";

const navigation = [
  { label: "Free Tools", href: "/#free-tools" },
  { label: "Landlords", href: "/#landlords" },
  { label: "Property Managers", href: "/managers" },
  { label: "Developers", href: "/developers" },
];
export function MarketingHeader({ manager = false }: { manager?: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const signIn = manager ? (
    <Link href="/manager/login" className={styles.signIn}>
      Sign In <ArrowUpRight size={15} aria-hidden="true" />
    </Link>
  ) : (
    <button
      type="button"
      className={styles.signIn}
      onClick={() => {
        setMenuOpen(false);
        setLoginOpen(true);
      }}
    >
      Sign In <ArrowUpRight size={15} aria-hidden="true" />
    </button>
  );
  return (
    <>
      <header
        className={styles.header}
        onKeyDown={(event) => {
          if (event.key === "Escape") setMenuOpen(false);
        }}
      >
        <div className={styles.headerInner}>
          <MarketingBrand />
          <nav aria-label="Main navigation" className={styles.desktopNav}>
            {navigation.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={
                  manager && item.href === "/managers" ? "page" : undefined
                }
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className={styles.headerActions}>
            {signIn}
            <button
              type="button"
              className={styles.menuButton}
              aria-expanded={menuOpen}
              aria-controls="marketing-mobile-navigation"
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? (
                <X size={22} aria-hidden="true" />
              ) : (
                <Menu size={22} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
        {menuOpen ? (
          <nav
            id="marketing-mobile-navigation"
            aria-label="Mobile navigation"
            className={styles.mobileNav}
          >
            {navigation.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            ))}
            <Link href="/agent/register" onClick={() => setMenuOpen(false)}>
              For agents
            </Link>
            <Link href="/blog" onClick={() => setMenuOpen(false)}>
              Blog
            </Link>
          </nav>
        ) : null}
      </header>
      {!manager ? (
        <LoginRoleSelectionModal
          open={loginOpen}
          onClose={() => setLoginOpen(false)}
        />
      ) : null}
    </>
  );
}
