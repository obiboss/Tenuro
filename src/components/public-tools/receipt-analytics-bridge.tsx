"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { RECEIPT_EVENTS, RECEIPT_FUNNEL_EVENT } from "@/lib/receipt-funnel";
import { receiptAnalyticsSession } from "@/lib/receipt-analytics-session";
import { safeAcquisition, safeAnalyticsPath } from "@/lib/receipt-acquisition";
const CONSENT_KEY = "bopa-analytics-consent";
type Message = {
  name: string;
  reason?: string;
  path: string;
  clientId: string;
  sessionId: string;
  acquisition: ReturnType<typeof safeAcquisition>;
};

export function ReceiptAnalyticsBridge({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const pending = useRef<Message[]>([]);
  const lastPage = useRef("");
  const identity = useRef("");
  const sessionId = useRef("");
  const acquisition = useRef<ReturnType<typeof safeAcquisition> | null>(null);
  const [consent, setConsent] = useState<"unknown" | "granted" | "denied">(
    "unknown",
  );
  useEffect(() => {
    if (!enabled) return;
    const timeout = window.setTimeout(() => {
      try {
        setConsent(
          navigator.doNotTrack === "1" ||
            (navigator as Navigator & { globalPrivacyControl?: boolean })
              .globalPrivacyControl
            ? "denied"
            : localStorage.getItem(CONSENT_KEY) === "granted"
              ? "granted"
              : localStorage.getItem(CONSENT_KEY) === "denied"
                ? "denied"
                : "unknown",
        );
      } catch {
        setConsent("denied");
      }
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [enabled]);
  useEffect(() => {
    const path = safeAnalyticsPath(pathname);
    if (!enabled || consent !== "granted" || !path) return;
    function send(name: string, reason?: string) {
      const arrival = !identity.current;
      try {
        const current = receiptAnalyticsSession(
          localStorage,
          sessionStorage,
          Date.now(),
          arrival ? document.referrer : "",
          arrival ? location.search : "",
        );
        identity.current = current.clientId;
        sessionId.current = current.sessionId;
        acquisition.current = current.acquisition;
      } catch {
        identity.current ||= crypto.randomUUID();
        sessionId.current ||= String(Math.floor(Date.now() / 1000));
        acquisition.current ||= safeAcquisition(
          document.referrer,
          location.search,
        );
      }
      const message = {
        name,
        reason,
        path: path!,
        clientId: identity.current,
        sessionId: sessionId.current,
        acquisition: acquisition.current!,
      };
      if (ready.current)
        frame.current?.contentWindow?.postMessage(message, "*");
      else if (pending.current.length < 50) pending.current.push(message);
    }
    if (lastPage.current !== path) {
      lastPage.current = path;
      send("page_view");
      if (path === "/receipt-generator") send("receipt_page_view");
    }
    function onReady(event: MessageEvent) {
      if (
        event.source !== frame.current?.contentWindow ||
        event.data !== "bopa-ga-ready"
      )
        return;
      ready.current = true;
      for (const message of pending.current.splice(0))
        frame.current?.contentWindow?.postMessage(message, "*");
    }
    function onFunnel(event: Event) {
      const detail = (event as CustomEvent).detail;
      if (
        path !== "/receipt-generator" ||
        !detail ||
        !RECEIPT_EVENTS.includes(detail.name) ||
        detail.name === "receipt_page_view"
      )
        return;
      send(
        detail.name,
        ["validation", "quota", "generation"].includes(detail.reason)
          ? detail.reason
          : undefined,
      );
    }
    window.addEventListener("message", onReady);
    window.addEventListener(RECEIPT_FUNNEL_EVENT, onFunnel);
    frame.current?.contentWindow?.postMessage({ name: "ping" }, "*");
    return () => {
      window.removeEventListener("message", onReady);
      window.removeEventListener(RECEIPT_FUNNEL_EVENT, onFunnel);
    };
  }, [consent, enabled, pathname]);
  if (!enabled) return null;
  if (consent === "unknown" && pathname === "/receipt-generator")
    return (
      <div
        role="region"
        aria-label="Optional analytics"
        className="my-4 flex w-full flex-wrap items-center gap-3 rounded-button border border-border-soft bg-white p-4 text-xs shadow-card"
      >
        <p className="flex-1 leading-5">
          Allow anonymous usage measurement? We record safe page and action
          categories, never your receipt details.
        </p>
        {(["granted", "denied"] as const).map((value) => (
          <button
            key={value}
            className="min-h-11 rounded border border-border-soft px-3 font-bold text-primary"
            onClick={() => {
              try {
                localStorage.setItem(CONSENT_KEY, value);
              } catch {}
              if (value === "denied") {
                try {
                  localStorage.removeItem("bopa-anonymous-analytics-client");
                  sessionStorage.removeItem("bopa-anonymous-analytics-session");
                  sessionStorage.removeItem("bopa-safe-acquisition");
                } catch {}
              }
              setConsent(value);
            }}
          >
            {value === "granted" ? "Allow analytics" : "No thanks"}
          </button>
        ))}
      </div>
    );
  if (consent !== "granted" || !safeAnalyticsPath(pathname)) return null;
  return (
    <>
      <div className="mx-auto max-w-7xl px-5 py-2 text-xs text-text-muted">
        {pathname === "/receipt-generator" ? (
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => {
              ready.current = false;
              lastPage.current = "";
              identity.current = "";
              pending.current = [];
              setConsent("unknown");
            }}
          >
            Analytics preferences
          </button>
        ) : null}
      </div>
      <iframe
        ref={frame}
        src="/receipt-analytics-frame.html"
        title="Privacy-isolated analytics"
        aria-hidden="true"
        tabIndex={-1}
        referrerPolicy="no-referrer"
        sandbox="allow-scripts"
        className="pointer-events-none absolute size-0 border-0"
        onLoad={() => {
          ready.current = false;
          frame.current?.contentWindow?.postMessage({ name: "ping" }, "*");
        }}
      />
    </>
  );
}
