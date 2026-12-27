"use client";

import { useEffect, useRef, type ReactNode } from "react";
import styles from "./manager-cta-group.module.css";

export function ManagerCtaMotion({ children }: { children: ReactNode }) {
  const groupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const group = groupRef.current;
    if (
      !group ||
      group.dataset.attention === "played" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && entry.intersectionRatio >= 0.65) {
          group.dataset.attention = "played";
          observer.disconnect();
        }
      },
      { threshold: 0.65, rootMargin: "0px 0px -24px 0px" },
    );
    observer.observe(group);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={groupRef} className={styles.group} data-manager-cta-group>
      {children}
    </div>
  );
}
