"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Download,
  FileText,
  LoaderCircle,
  ShieldCheck,
  WalletCards,
} from "lucide-react";
import type {
  StatementPageData,
  StatementPreview,
} from "@/lib/landlord-statement-data";
import { previewLandlordStatement } from "@/lib/landlord-statement-preview";
import { BOPA_WHATSAPP_NUMBER } from "@/constants/bopa-contact";
import { buildWaMeUrl } from "@/lib/whatsapp";
import {
  statementKobo,
  type PaidRepairConfirmation,
} from "@/lib/landlord-statement";
import {
  statementDisplayDate,
  statementMoney,
  statementSummaryRows,
} from "@/lib/landlord-statement-format";

type RepairChoice = { state: "unknown" | "unpaid" | "paid"; date: string };
const field =
  "min-h-12 w-full rounded-xl border border-border-soft bg-white px-3 text-sm font-semibold text-text-strong outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";
const label = "mb-2 block text-xs font-extrabold text-text-muted";

export function ManagerLandlordStatementWorkspace({
  data,
}: {
  data: StatementPageData;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [ownerId, setOwnerId] = useState(data.dataset?.landlord.id ?? "");
  const [propertyId, setPropertyId] = useState(data.request.propertyId ?? "");
  const [from, setFrom] = useState(data.request.dateFrom);
  const [to, setTo] = useState(data.request.dateTo);
  const [openingAmount, setOpeningAmount] = useState(
    data.request.opening ? String(data.request.opening.amount) : "",
  );
  const [openingDate, setOpeningDate] = useState(
    data.request.opening?.date ?? data.request.dateFrom,
  );
  const [choices, setChoices] = useState<Record<string, RepairChoice>>({});
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [recordsChanged, setRecordsChanged] = useState(false);
  const initialPreview = () =>
    data.dataset?.properties.length
      ? previewLandlordStatement(data.dataset, data.request)
      : null;
  const [preview, setPreview] = useState<StatementPreview | null>(
    initialPreview,
  );
  const signature = JSON.stringify({
    ownerId,
    propertyId,
    from,
    to,
    openingAmount,
    openingDate,
    choices,
  });
  const [applied, setApplied] = useState(signature);
  const dirty =
    applied !== signature ||
    Boolean(preview && preview.dataset.version !== data.dataset?.version);
  const dataset = data.dataset;
  const repairs =
    dataset?.repairs.filter(
      (repair) =>
        !repair.cancelled &&
        (!propertyId || repair.propertyId === propertyId) &&
        repair.reportedDate <= to,
    ) ?? [];

  function generate(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (ownerId !== dataset?.landlord.id) {
      const query = new URLSearchParams({
        landlordClientId: ownerId,
        dateFrom: from,
        dateTo: to,
      });
      startTransition(() =>
        router.push(`/manager/reports?${query.toString()}`),
      );
      return;
    }
    if (!dataset) return;
    try {
      const confirmations: PaidRepairConfirmation[] = Object.entries(choices)
        .filter(([, choice]) => choice.state !== "unknown")
        .map(([repairId, choice]) => ({
          repairId,
          paid: choice.state === "paid",
          approved: choice.state === "paid",
          date: choice.state === "paid" ? choice.date : null,
        }));
      const request = {
        landlordClientId: ownerId,
        propertyId: propertyId || null,
        dateFrom: from,
        dateTo: to,
        opening: openingAmount.trim()
          ? {
              amount: statementKobo(openingAmount.replaceAll(",", "")) / 100,
              date: openingDate,
            }
          : null,
        repairConfirmations: confirmations,
        dataVersion: dataset.version,
      };
      const next = previewLandlordStatement(dataset, request);
      if (
        next.statement.issues.some(
          (issue) => issue.code === "repair_confirmation_invalid",
        )
      )
        throw new Error(
          "Review the payment dates and actual costs for confirmed repairs.",
        );
      setPreview(next);
      setApplied(signature);
      setRecordsChanged(false);
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Review the statement details.",
      );
    }
  }
  async function download() {
    if (!preview || dirty) return;
    setDownloading(true);
    setError("");
    try {
      const response = await fetch("/manager/reports/unified/download", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preview.request),
      });
      if (!response.ok) {
        if (response.status === 409) setRecordsChanged(true);
        const body = await response.json();
        throw new Error(body.message ?? "The PDF could not be prepared.");
      }
      if (!response.headers.get("content-type")?.includes("application/pdf"))
        throw new Error("Sign in again, then reopen the statement.");
      const blob = await response.blob(),
        href = URL.createObjectURL(blob),
        link = document.createElement("a");
      link.href = href;
      link.download = `landlord-statement-${preview.statement.from}-to-${preview.statement.to}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Please try the download again.",
      );
    } finally {
      setDownloading(false);
    }
  }
  function share() {
    if (!preview?.dataset.landlord.phone || dirty) return;
    const message = [
      `Hello ${preview.dataset.landlord.name},`,
      `Your statement: ${statementDisplayDate(preview.statement.from)} to ${statementDisplayDate(preview.statement.to)}.`,
      ...statementSummaryRows(preview.statement).map(
        (row) => `${row.label}: ${statementMoney(row.value)}`,
      ),
      ...(preview.statement.status === "needs_review"
        ? ["Some figures need confirmation; please review the full statement."]
        : []),
      preview.dataset.organization.name,
    ].join("\n");
    window.open(
      `https://wa.me/${preview.dataset.landlord.phone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-primary">
            Reports / Owner accounts
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-text-strong sm:text-3xl">
            Landlord statement
          </h1>
          <p className="mt-2 text-sm font-semibold text-text-muted">
            A clear account of rent collected, payments made, and money held.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-border-soft bg-white px-3 py-2 text-xs font-bold text-text-muted">
          <ShieldCheck size={15} className="text-primary" />
          Private company report
        </span>
      </header>

      <form
        onInvalid={(event) => {
          const details = (event.target as HTMLElement).closest("details");
          if (details) details.open = true;
        }}
        onSubmit={generate}
        className="rounded-2xl border border-border-soft bg-white p-4 shadow-sm sm:p-5"
        aria-label="Statement selection"
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1.2fr_1fr_1fr_auto] xl:items-end">
          <label>
            <span className={label}>Owner</span>
            <select
              aria-label="Owner"
              value={ownerId}
              onChange={(event) => {
                setOwnerId(event.target.value);
                setPropertyId("");
                setOpeningAmount("");
                setChoices({});
              }}
              className={field}
              required
            >
              <option value="">Select an owner</option>
              {data.landlordOptions.map((owner) => (
                <option key={owner.id} value={owner.id}>
                  {owner.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={label}>Statement month</span>
            <input
              aria-label="Statement month"
              type="month"
              value={from.slice(0, 7)}
              onChange={(event) => {
                const value = event.target.value;
                if (!value) return;
                const first = value + "-01",
                  [year, month] = value.split("-").map(Number);
                setFrom(first);
                setTo(
                  new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
                );
                if (!openingAmount) setOpeningDate(first);
              }}
              className={field}
            />
          </label>
          <label>
            <span className={label}>Property</span>
            <select
              aria-label="Property"
              value={propertyId}
              disabled={ownerId !== dataset?.landlord.id}
              onChange={(event) => {
                setPropertyId(event.target.value);
                setOpeningAmount("");
                setOpeningDate(from);
                setChoices({});
              }}
              className={field}
            >
              <option value="">All owner&apos;s properties</option>
              {dataset?.properties.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name}
                  {property.status === "archived" ? " (archived)" : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={!ownerId || pending}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-extrabold text-white shadow-soft transition hover:bg-primary/90 disabled:opacity-50"
          >
            {pending ? (
              <LoaderCircle size={18} className="animate-spin" />
            ) : (
              <FileText size={18} />
            )}
            {pending ? "Loading owner…" : "Generate statement"}
          </button>
        </div>
        <details className="mt-4 border-t border-border-soft pt-3">
          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between text-sm font-bold text-text-muted">
            Custom dates & opening balance
            <ChevronDown size={16} />
          </summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label>
              <span className={label}>From</span>
              <input
                aria-label="From"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
                className={field}
                required
              />
            </label>
            <label>
              <span className={label}>To</span>
              <input
                aria-label="To"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
                className={field}
                required
              />
            </label>
            <label>
              <span className={label}>Opening held balance (₦)</span>
              <input
                aria-label="Opening held balance"
                inputMode="decimal"
                value={openingAmount}
                onChange={(event) => setOpeningAmount(event.target.value)}
                placeholder="Enter a confirmed amount"
                className={field}
              />
            </label>
            <label>
              <span className={label}>Opening balance date</span>
              <input
                aria-label="Opening balance date"
                type="date"
                value={openingDate}
                onChange={(event) => setOpeningDate(event.target.value)}
                max={from}
                className={field}
              />
            </label>
          </div>
          <p className="mt-3 text-xs font-semibold leading-5 text-text-muted">
            Enter the money held at the start of this date, excluding deposits.
            BOPA carries recorded movements forward to your selected period. The
            amount applies to this statement only.
          </p>
        </details>
        {ownerId === dataset?.landlord.id && repairs.length > 0 ? (
          <details className="mt-3 border-t border-border-soft pt-3">
            <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between text-sm font-bold text-text-muted">
              <span>
                Repair payment confirmations{" "}
                <span className="ml-1 rounded-full bg-surface px-2 py-1 text-xs">
                  {repairs.length}
                </span>
              </span>
              <ChevronDown size={16} />
            </summary>
            <p className="my-3 text-xs font-semibold leading-5 text-text-muted">
              Only paid, approved repairs reduce held funds. Confirmations apply
              to this statement; your maintenance records stay unchanged.
            </p>
            <div className="divide-y divide-border-soft">
              {repairs.map((repair) => {
                const choice = choices[repair.id] ?? {
                  state: "unknown",
                  date: "",
                };
                return (
                  <div
                    key={repair.id}
                    className="grid gap-3 py-4 md:grid-cols-[1fr_210px_180px] md:items-center"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-text-strong">
                        {repair.label}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-text-muted">
                        Actual {statementMoney(repair.actualCost)} · Estimate{" "}
                        {statementMoney(repair.estimate)}
                      </p>
                    </div>
                    <select
                      aria-label={`Payment status: ${repair.label}`}
                      value={choice.state}
                      onChange={(event) =>
                        setChoices({
                          ...choices,
                          [repair.id]: {
                            ...choice,
                            state: event.target.value as RepairChoice["state"],
                          },
                        })
                      }
                      className={field}
                    >
                      <option value="unknown">Not confirmed</option>
                      <option value="unpaid">Not paid</option>
                      <option value="paid" disabled={repair.actualCost <= 0}>
                        Paid and approved
                      </option>
                    </select>
                    {choice.state === "paid" ? (
                      <label>
                        <span className="sr-only">
                          Payment date: {repair.label}
                        </span>
                        <input
                          aria-label={`Payment date: ${repair.label}`}
                          type="date"
                          min={repair.reportedDate}
                          max={dataset?.capturedDate}
                          value={choice.date}
                          onChange={(event) =>
                            setChoices({
                              ...choices,
                              [repair.id]: {
                                ...choice,
                                date: event.target.value,
                              },
                            })
                          }
                          className={field}
                          required
                        />
                      </label>
                    ) : (
                      <p className="text-xs font-semibold text-text-muted">
                        {repair.actualCost <= 0
                          ? "Actual cost is not recorded."
                          : "No cash deduction until confirmed."}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
        ) : null}
        {dirty ? (
          <p className="mt-3 text-xs font-bold text-primary" role="status">
            Generate the statement to apply your changes.
          </p>
        ) : null}
      </form>
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-danger/20 bg-danger-soft p-4 text-sm font-bold text-danger"
        >
          {error}
          {recordsChanged ? (
            <button
              type="button"
              className="ml-3 underline underline-offset-4"
              disabled={pending}
              onClick={() => startTransition(() => router.refresh())}
            >
              {pending ? "Refreshing…" : "Refresh records, then generate again"}
            </button>
          ) : null}
        </div>
      ) : null}
      {!preview ? (
        <section className="rounded-2xl border border-border-soft bg-white p-10 text-center">
          <Building2 className="mx-auto text-primary" size={32} />
          <h2 className="mt-4 text-lg font-extrabold text-text-strong">
            Start with an owner and property
          </h2>
          <p className="mt-2 text-sm text-text-muted">
            Add these records to prepare your first statement.
          </p>
          <Link
            href="/manager/landlords"
            prefetch={false}
            className="mt-5 inline-block font-bold text-primary"
          >
            View owners
          </Link>
        </section>
      ) : (
        <>
          <section
            className="overflow-hidden rounded-2xl border border-border-soft bg-white shadow-sm"
            aria-label="Statement preview"
          >
            <div className="flex flex-col justify-between gap-4 border-b border-border-soft p-5 sm:flex-row sm:items-start">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-widest text-text-muted">
                  Statement preview
                </p>
                <h2 className="mt-2 text-2xl font-black tracking-tight text-text-strong">
                  {preview.dataset.landlord.name}
                </h2>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-text-muted">
                  <CalendarDays size={15} />
                  {statementDisplayDate(preview.statement.from)} —{" "}
                  {statementDisplayDate(preview.statement.to)}
                </p>
                <p className="mt-1 text-xs font-semibold text-text-muted">
                  {preview.request.propertyId
                    ? preview.dataset.properties.find(
                        (property) =>
                          property.id === preview.request.propertyId,
                      )?.name
                    : `All properties · ${preview.dataset.properties.length}`}
                </p>
              </div>
              <span
                className={`inline-flex w-fit items-center gap-2 rounded-full px-3 py-2 text-xs font-extrabold ${preview.statement.status === "ready" ? "bg-success-soft text-success" : "bg-warning-soft text-text-strong"}`}
              >
                {preview.statement.status === "ready" ? (
                  <CheckCircle2 size={15} />
                ) : (
                  <CircleAlert size={15} />
                )}
                {preview.statement.status === "ready"
                  ? "Ready for review"
                  : "Needs confirmation"}
              </span>
            </div>
            <div className="grid gap-5 p-4 sm:p-5 xl:grid-cols-[1fr_1.8fr]">
              <div className="rounded-2xl bg-[#102653] p-5 text-white">
                <WalletCards size={25} className="text-blue-200" />
                <p className="mt-5 text-sm font-bold text-blue-100">
                  Closing held balance
                </p>
                <p className="mt-2 break-words text-3xl font-black tracking-tight tabular-nums">
                  {statementMoney(preview.statement.closingBalance)}
                </p>
                <p className="mt-3 text-xs font-medium leading-5 text-blue-100">
                  {preview.statement.closingBalance === null
                    ? "Confirm the opening balance and review flagged records."
                    : preview.statement.closingBalance < 0
                      ? "A negative balance means payments exceeded recorded funds held."
                      : "Calculated from recorded cash movements. Deposits are separate."}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {statementSummaryRows(preview.statement)
                  .filter((row) => row.label !== "Closing held balance")
                  .map((row) => (
                    <div
                      key={row.label}
                      className="rounded-xl border border-border-soft bg-surface/50 p-4"
                    >
                      <p className="text-xs font-bold text-text-muted">
                        {row.label}
                      </p>
                      <p className="mt-2 break-words text-lg font-black tabular-nums text-text-strong">
                        {statementMoney(row.value)}
                      </p>
                    </div>
                  ))}
              </div>
            </div>
            <div className="grid gap-3 border-t border-border-soft bg-surface/50 p-4 sm:grid-cols-3 sm:p-5">
              <div>
                <p className="text-xs font-extrabold text-text-muted">
                  Tenant arrears at period end
                </p>
                <p className="mt-2 font-black text-text-strong">
                  {statementMoney(preview.statement.arrears)}
                </p>
                <p className="mt-1 text-xs text-text-muted">
                  Separate from money held.
                </p>
              </div>
              <div>
                <p className="text-xs font-extrabold text-text-muted">
                  Deposits in recorded receipts
                </p>
                <p className="mt-2 font-black text-text-strong">
                  {statementMoney(preview.statement.depositsRecorded)}
                </p>
                <p className="mt-1 text-xs text-text-muted">
                  Excluded from the rent balance.
                </p>
              </div>
              <div>
                <p className="text-xs font-extrabold text-text-muted">
                  Awaiting transfer confirmation
                </p>
                <p className="mt-2 font-black text-text-strong">
                  {statementMoney(preview.statement.pendingRemittances)}
                </p>
                <p className="mt-1 text-xs text-text-muted">
                  Not deducted until completed.
                </p>
              </div>
            </div>
            {preview.statement.issues.length ? (
              <details className="border-t border-border-soft p-4 sm:p-5">
                <summary className="cursor-pointer text-sm font-extrabold text-text-strong">
                  Review notes · {preview.statement.issues.length}
                </summary>
                <ul className="mt-3 space-y-2 pl-4 text-sm leading-6 text-text-muted">
                  {preview.statement.issues.map((issue, index) => (
                    <li key={issue.code + index} className="list-disc">
                      {issue.message}
                      {issue.reference ? (
                        <span className="ml-1 text-xs">
                          Record …{issue.reference.slice(-8)}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            <div className="flex flex-col gap-3 border-t border-border-soft p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <p className="text-xs font-semibold text-text-muted">
                {preview.dataset.organization.name} · NGN
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={dirty || downloading}
                  onClick={download}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-extrabold text-white disabled:opacity-40 sm:flex-none"
                >
                  {downloading ? (
                    <LoaderCircle size={17} className="animate-spin" />
                  ) : (
                    <Download size={17} />
                  )}
                  Download PDF
                </button>
                <button
                  type="button"
                  disabled={dirty || !preview.dataset.landlord.phone}
                  onClick={share}
                  className="min-h-11 rounded-xl border border-border-soft px-4 text-sm font-extrabold text-text-strong disabled:opacity-40"
                >
                  Share summary
                </button>
              </div>
            </div>
          </section>
          <details
            className="rounded-2xl border border-border-soft bg-white p-4 shadow-sm sm:p-5"
            open
          >
            <summary className="cursor-pointer text-base font-extrabold text-text-strong">
              Cash movement breakdown{" "}
              <span className="ml-1 text-sm font-semibold text-text-muted">
                {preview.statement.lines.length} entries
              </span>
            </summary>
            <p className="mt-2 text-xs leading-5 text-text-muted">
              Each fee follows the amount saved with its receipt. Reversals
              appear on their recorded dates.
            </p>
            <div className="mt-4 divide-y divide-border-soft">
              {preview.statement.lines.length ? (
                preview.statement.lines.map((line) => (
                  <article
                    key={line.id}
                    className="flex min-w-0 items-start gap-3 py-4"
                  >
                    <span
                      className={`mt-1 rounded-full p-2 ${line.amount >= 0 ? "bg-success-soft text-success" : "bg-surface text-text-muted"}`}
                    >
                      {line.amount >= 0 ? (
                        <ArrowDownLeft size={15} />
                      ) : (
                        <ArrowUpRight size={15} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-extrabold text-text-strong">
                        {line.label}
                        {line.reversal ? " · Reversal" : ""}
                      </p>
                      <p className="mt-1 break-all text-xs text-text-muted">
                        {statementDisplayDate(line.date)} ·{" "}
                        {line.reference ||
                          `…${line.id.split(":")[0].slice(-8)}`}
                      </p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="break-words text-sm font-extrabold tabular-nums text-text-strong">
                        {line.amount > 0 ? "+" : ""}
                        {statementMoney(line.amount)}
                      </p>
                      <p className="mt-1 text-[11px] text-text-muted">
                        Held: {statementMoney(line.runningBalance)}
                      </p>
                    </div>
                  </article>
                ))
              ) : (
                <p className="py-5 text-sm text-text-muted">
                  No completed cash movements in this period.
                </p>
              )}
            </div>
          </details>
          <details className="rounded-2xl border border-border-soft bg-white p-4 shadow-sm sm:p-5">
            <summary className="cursor-pointer text-sm font-extrabold text-text-strong">
              Current tenant balances & other amounts
            </summary>
            <p className="my-3 text-xs leading-5 text-text-muted">
              Current records as at{" "}
              {statementDisplayDate(preview.dataset.capturedDate)}. These are
              not a historical arrears ledger.
            </p>
            <div className="mb-3 grid gap-2 sm:grid-cols-2">
              {preview.dataset.properties
                .filter(
                  (property) =>
                    !preview.request.propertyId ||
                    property.id === preview.request.propertyId,
                )
                .map((property) => {
                  const units = preview.dataset.units.filter(
                    (unit) => unit.propertyId === property.id,
                  );
                  const occupied = new Set(
                    preview.dataset.currentTenants
                      .filter((tenant) => tenant.propertyId === property.id)
                      .map((tenant) => tenant.unitId),
                  ).size;
                  return (
                    <p
                      key={property.id}
                      className="rounded-xl bg-surface p-3 text-xs leading-5 text-text-muted"
                    >
                      <strong className="block text-text-strong">
                        {property.name}
                      </strong>
                      {units.length} units · {occupied} with active tenants ·{" "}
                      {units.filter((unit) => unit.status === "vacant").length}{" "}
                      marked vacant
                    </p>
                  );
                })}
            </div>
            {preview.dataset.currentTenants
              .filter(
                (tenant) =>
                  !preview.request.propertyId ||
                  tenant.propertyId === preview.request.propertyId,
              )
              .map((tenant) => (
                <div
                  key={tenant.id}
                  className="flex justify-between gap-3 border-t border-border-soft py-3 text-sm"
                >
                  <span className="font-semibold text-text-strong">
                    {tenant.name} · {tenant.unit}
                  </span>
                  <span className="font-extrabold tabular-nums">
                    {statementMoney(tenant.balance)}
                  </span>
                </div>
              ))}
            <dl className="mt-3 grid gap-3 rounded-xl bg-surface p-4 text-sm sm:grid-cols-3">
              {preview.statement.directFeesRecorded ? (
                <div>
                  <dt className="text-xs text-text-muted">
                    Fees on owner-received rent
                  </dt>
                  <dd className="mt-1 font-bold">
                    {statementMoney(preview.statement.directFeesRecorded)}
                  </dd>
                  <p className="mt-1 text-xs text-text-muted">
                    Recorded fees; not deducted from money held.
                  </p>
                </div>
              ) : null}
              <div>
                <dt className="text-xs text-text-muted">
                  Estimated work (not deducted)
                </dt>
                <dd className="mt-1 font-bold">
                  {statementMoney(preview.statement.estimates)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">
                  Unconfirmed rent (not collected)
                </dt>
                <dd className="mt-1 font-bold">
                  {statementMoney(preview.statement.pendingReceipts)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">
                  Other charges recorded
                </dt>
                <dd className="mt-1 font-bold">
                  {statementMoney(preview.statement.otherChargesRecorded)}
                </dd>
              </div>
            </dl>
          </details>
        </>
      )}
      <p className="py-3 text-center text-xs text-text-muted">
        Need help with your statement?{" "}
        <a
          className="font-bold text-primary underline underline-offset-4"
          href={buildWaMeUrl({
            phoneNumber: BOPA_WHATSAPP_NUMBER,
            message: "Hello BOPA, I need help with a landlord statement.",
          })}
          target="_blank"
          rel="noopener noreferrer"
        >
          Chat with BOPA on WhatsApp
        </a>
      </p>
    </div>
  );
}
