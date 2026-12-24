/** Pure statement arithmetic. Amounts enter in naira; all arithmetic uses kobo. */
export type StatementScope = {
  organizationId: string;
  landlordId: string;
  propertyId: string;
};
export type StatementPayment = StatementScope & {
  id: string;
  tenantId: string;
  label: string;
  date: string;
  rent: number;
  otherCharges: number;
  deposit: number;
  fee: number;
  deductions: number;
  custody: "manager" | "landlord" | "split" | "unknown";
  status:
    | "recorded"
    | "verified"
    | "pending_confirmation"
    | "rejected"
    | "reversed";
  reversedAt: string | null;
  originallyAccepted: boolean;
  reference: string | null;
  feeDescription: string;
  sourceIssue?: string;
};
export type StatementRemittance = Omit<StatementScope, "propertyId"> & {
  id: string;
  propertyId: string | null;
  date: string;
  amount: number;
  status:
    | "recorded"
    | "confirmed"
    | "pending_confirmation"
    | "rejected"
    | "reversed";
  reversedAt: string | null;
  originallyAccepted: boolean;
  reference: string | null;
};
export type StatementRepair = StatementScope & {
  id: string;
  label: string;
  reportedDate: string;
  actualCost: number;
  estimate: number;
  cancelled: boolean;
};
export type PaidRepairConfirmation = {
  repairId: string;
  paid: boolean;
  approved: boolean;
  date: string | null;
};
export type StatementCharge = StatementScope & {
  id: string;
  tenantId: string;
  date: string;
  amount: number;
};
export type StatementInput = {
  organizationId: string;
  landlordId: string;
  propertyIds: string[];
  includeUnallocatedRemittances: boolean;
  from: string;
  to: string;
  opening: { date: string; amount: number; source: string } | null;
  payments: StatementPayment[];
  remittances: StatementRemittance[];
  repairs: StatementRepair[];
  repairConfirmations: PaidRepairConfirmation[];
  /** Undefined means the source does not contain a complete dated rent ledger. */
  charges?: StatementCharge[];
};
export type StatementIssue = {
  code: string;
  message: string;
  reference?: string;
};
export type StatementLine = {
  id: string;
  date: string;
  label: string;
  reference: string | null;
  kind: "rent" | "fee" | "deduction" | "owner_direct" | "repair" | "remittance";
  amount: number;
  reversal: boolean;
  runningBalance: number | null;
};
export type LandlordStatement = {
  from: string;
  to: string;
  openingDate: string | null;
  openingSource: string | null;
  openingBalance: number | null;
  closingBalance: number | null;
  collected: number;
  fees: number;
  deductions: number;
  paidRepairs: number;
  remitted: number;
  routedToOwner: number;
  periodMovement: number;
  otherChargesRecorded: number;
  directFeesRecorded: number;
  depositsRecorded: number;
  arrears: number | null;
  pendingReceipts: number;
  pendingRemittances: number;
  estimates: number;
  repairsNeedingConfirmation: string[];
  reconciliationDifference: number;
  lines: StatementLine[];
  issues: StatementIssue[];
  status: "ready" | "needs_review";
};

export function statementDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error("Enter a valid date.");
  const parsed = new Date(`${value}T00:00:00Z`);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new Error("Enter a valid calendar date.");
  }
  return value;
}

export function statementEventDate(value: string): string {
  if (value.length === 10) return statementDate(value);
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime()))
    throw new Error("A transaction date is invalid.");
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(parsed);
}

export function statementKobo(value: number | string): number {
  if (typeof value === "number" && !Number.isFinite(value))
    throw new Error("Enter a finite amount.");
  const text = String(value).trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new Error("Enter a valid money amount.");
  const fraction = (match[3] ?? "").padEnd(3, "0");
  let minor = BigInt(match[2]) * BigInt(100) + BigInt(fraction.slice(0, 2));
  if (Number(fraction[2]) >= 5) minor += BigInt(1);
  if (match[1]) minor = -minor;
  const result = Number(minor);
  if (!Number.isSafeInteger(result))
    throw new Error("The amount is too large.");
  return result;
}
function add(left: number, right: number): number {
  const value = left + right;
  if (!Number.isSafeInteger(value))
    throw new Error("Statement total exceeds the supported amount.");
  return value;
}
const naira = (minor: number) => (minor === 0 ? 0 : minor / 100);

export function calculateLandlordStatement(
  input: StatementInput,
): LandlordStatement {
  const from = statementDate(input.from),
    to = statementDate(input.to);
  if (from > to)
    throw new Error("The end date cannot be before the start date.");
  if (!input.propertyIds.length) throw new Error("Select an owner's property.");
  const properties = new Set(input.propertyIds);
  if (properties.size !== input.propertyIds.length)
    throw new Error("Duplicate property in statement scope.");
  const scoped = (
    row: Omit<StatementScope, "propertyId"> & { propertyId?: string | null },
  ) =>
    row.organizationId === input.organizationId &&
    row.landlordId === input.landlordId;
  const propertyScoped = (row: StatementScope) =>
    scoped(row) && properties.has(row.propertyId);
  const issues: StatementIssue[] = [];
  const issue = (code: string, message: string, reference?: string) => {
    if (
      !issues.some((item) => item.code === code && item.reference === reference)
    )
      issues.push({ code, message, reference });
  };
  let seed: number | null = null,
    seedDate: string | null = null;
  if (input.opening) {
    seedDate = statementDate(input.opening.date);
    if (seedDate > from)
      throw new Error(
        "Opening balance date must be on or before the period start.",
      );
    seed = statementKobo(input.opening.amount);
  } else
    issue(
      "opening_missing",
      "Add an opening balance to calculate the closing balance.",
    );
  const events: Array<
    Omit<StatementLine, "runningBalance"> & { minor: number }
  > = [];
  const memo: Array<{
    directFee: number;
    date: string;
    other: number;
    deposit: number;
    rent: number;
    tenantId: string;
  }> = [];
  let pendingReceipts = 0,
    pendingRemittances = 0,
    estimates = 0;
  let invalidCashHistory = false;
  const nonnegative = (value: number) => {
    const minor = statementKobo(value);
    if (minor < 0)
      throw new Error(
        "Transaction amounts cannot be negative; use a dated reversal.",
      );
    return minor;
  };
  const within = (date: string) => date >= from && date <= to;
  const push = (
    id: string,
    date: string,
    kind: StatementLine["kind"],
    label: string,
    minor: number,
    reference: string | null,
    reversal = false,
  ) => {
    if (date <= to && minor)
      events.push({
        id,
        date,
        kind,
        label,
        minor,
        amount: naira(minor),
        reference,
        reversal,
      });
  };
  const seen = new Set<string>();
  for (const payment of input.payments.filter(propertyScoped)) {
    if (seen.has(`payment:${payment.id}`))
      throw new Error("Duplicate payment record in statement.");
    seen.add(`payment:${payment.id}`);
    try {
      const date = statementEventDate(payment.date);
      if (date > to) continue;
      const rent = nonnegative(payment.rent),
        fee = nonnegative(payment.fee);
      const other = nonnegative(payment.otherCharges),
        deposit = nonnegative(payment.deposit);
      const deduction = nonnegative(payment.deductions);
      if (deposit > other)
        throw new Error("Deposit exceeds the recorded non-rent charges.");
      if (payment.status === "pending_confirmation") {
        if (within(date)) pendingReceipts = add(pendingReceipts, rent);
        continue;
      }
      if (payment.status === "rejected") continue;
      if (payment.sourceIssue) {
        invalidCashHistory = true;
        issue("receipt_reconciliation", payment.sourceIssue, payment.id);
        continue;
      }
      if (
        payment.status === "reversed" &&
        (!payment.originallyAccepted || !payment.reversedAt)
      ) {
        issue(
          "reversal_history",
          "A reversed receipt has incomplete confirmation/date history.",
          payment.id,
        );
        invalidCashHistory = true;
        continue;
      }
      if (payment.custody === "unknown") {
        issue(
          "custody_unknown",
          "A receipt does not identify who received the money.",
          payment.id,
        );
        invalidCashHistory = true;
        continue;
      }
      const apply = (eventDate: string, sign: number, reversal: boolean) => {
        const suffix = reversal ? ":reversal" : "";
        memo.push({
          directFee: payment.custody === "landlord" ? fee * sign : 0,
          date: eventDate,
          rent: rent * sign,
          other: (other - deposit) * sign,
          deposit: deposit * sign,
          tenantId: payment.tenantId,
        });
        push(
          payment.id + suffix + ":rent",
          eventDate,
          "rent",
          payment.label,
          rent * sign,
          payment.reference,
          reversal,
        );
        if (payment.custody !== "landlord") {
          push(
            payment.id + suffix + ":fee",
            eventDate,
            "fee",
            payment.feeDescription,
            -fee * sign,
            payment.reference,
            reversal,
          );
          push(
            payment.id + suffix + ":deduction",
            eventDate,
            "deduction",
            "Recorded processing deductions",
            -deduction * sign,
            payment.reference,
            reversal,
          );
        }
        if (payment.custody === "landlord" || payment.custody === "split") {
          const routed =
            payment.custody === "landlord" ? rent : rent - fee - deduction;
          push(
            payment.id + suffix + ":direct",
            eventDate,
            "owner_direct",
            "Received directly / routed to owner",
            -routed * sign,
            payment.reference,
            reversal,
          );
        }
      };
      const reversed =
        payment.status === "reversed"
          ? statementEventDate(payment.reversedAt!)
          : null;
      if (reversed && reversed < date)
        throw new Error("Reversal date precedes the receipt.");
      apply(date, 1, false);
      if (payment.status === "reversed") {
        apply(reversed!, -1, true);
      }
    } catch {
      invalidCashHistory = true;
      issue(
        "receipt_invalid",
        "A receipt needs its amount/date reviewed.",
        payment.id,
      );
    }
  }
  for (const row of input.remittances.filter(scoped)) {
    if (row.propertyId && !properties.has(row.propertyId)) continue;
    if (seen.has(`remittance:${row.id}`))
      throw new Error("Duplicate remittance record in statement.");
    seen.add(`remittance:${row.id}`);
    try {
      const date = statementEventDate(row.date);
      if (date > to) continue;
      const amount = nonnegative(row.amount);
      if (row.status === "pending_confirmation") {
        if (
          within(date) &&
          (row.propertyId !== null || input.includeUnallocatedRemittances)
        )
          pendingRemittances = add(pendingRemittances, amount);
        continue;
      }
      if (row.propertyId === null && !input.includeUnallocatedRemittances) {
        if (date <= to && row.status !== "rejected") {
          issue(
            "unallocated_transfer",
            "An owner-wide transfer cannot be allocated to this property.",
            row.id,
          );
          invalidCashHistory = true;
        }
        continue;
      }
      // Caller must flag property-only statements before assigning owner-wide transfers.
      if (row.status === "rejected") continue;
      if (
        row.status === "reversed" &&
        (!row.originallyAccepted || !row.reversedAt)
      ) {
        invalidCashHistory = true;
        issue(
          "remittance_reversal_history",
          "A reversed transfer needs its original completion/date confirmed.",
          row.id,
        );
        continue;
      }
      const reversed =
        row.status === "reversed" ? statementEventDate(row.reversedAt!) : null;
      if (reversed && reversed < date)
        throw new Error("Reversal date precedes the transfer.");
      push(
        row.id,
        date,
        "remittance",
        "Completed owner remittance",
        -amount,
        row.reference,
      );
      if (row.status === "reversed") {
        push(
          row.id + ":reversal",
          reversed!,
          "remittance",
          "Remittance reversal",
          amount,
          row.reference,
          true,
        );
      }
    } catch {
      invalidCashHistory = true;
      issue(
        "remittance_invalid",
        "A remittance needs its amount/date reviewed.",
        row.id,
      );
    }
  }
  const confirmations = new Map<string, PaidRepairConfirmation>();
  for (const confirmation of input.repairConfirmations) {
    if (confirmations.has(confirmation.repairId))
      throw new Error("Duplicate repair confirmation.");
    if (
      !input.repairs.some(
        (repair) =>
          propertyScoped(repair) && repair.id === confirmation.repairId,
      )
    )
      throw new Error(
        "Repair confirmation is outside the selected owner/property.",
      );
    confirmations.set(confirmation.repairId, confirmation);
  }
  const repairsNeedingConfirmation: string[] = [];
  for (const repair of input.repairs.filter(propertyScoped)) {
    if (repair.cancelled) continue;
    try {
      const reported = statementEventDate(repair.reportedDate);
      if (reported > to) continue;
      const confirmation = confirmations.get(repair.id);
      if (!confirmation) {
        if (within(reported))
          estimates = add(estimates, nonnegative(repair.estimate));
        repairsNeedingConfirmation.push(repair.id);
        issue(
          "repair_payment_unknown",
          "Confirm repair payments; estimates and job completion do not establish payment.",
        );
        continue;
      }
      if (!confirmation.paid) {
        if (within(reported))
          estimates = add(estimates, nonnegative(repair.estimate));
        continue;
      }
      if (!confirmation.approved || !confirmation.date)
        throw new Error("Confirm approval and payment date for a paid repair.");
      const paid = statementDate(confirmation.date);
      if (paid < reported)
        throw new Error("Repair payment date precedes its reported date.");
      if (nonnegative(repair.actualCost) === 0)
        throw new Error("A paid repair needs a recorded actual cost.");
      if (paid > to && within(reported))
        estimates = add(estimates, nonnegative(repair.estimate));
      push(
        repair.id,
        paid,
        "repair",
        repair.label,
        -nonnegative(repair.actualCost),
        null,
      );
    } catch {
      invalidCashHistory = true;
      issue(
        "repair_confirmation_invalid",
        "A repair payment confirmation needs review.",
        repair.id,
      );
    }
  }
  // Preserve receipt-before-fee insertion order within a day's movements.
  // Dates have no reliable intraday timestamp, so do not imply one by sorting IDs.
  events.sort((a, b) => a.date.localeCompare(b.date));
  let opening = seed;
  if (opening !== null)
    for (const event of events)
      if (event.date >= seedDate! && event.date < from)
        opening = add(opening, event.minor);
  const periodEvents = events.filter((event) => within(event.date));
  const sumKind = (kind: StatementLine["kind"]) =>
    periodEvents
      .filter((event) => event.kind === kind)
      .reduce((total, event) => add(total, event.minor), 0);
  const movement = periodEvents.reduce(
    (total, event) => add(total, event.minor),
    0,
  );
  let running = invalidCashHistory ? null : opening;
  const lines = periodEvents.map(({ minor, ...event }) => {
    if (running !== null) running = add(running, minor);
    return {
      ...event,
      runningBalance: running === null ? null : naira(running),
    };
  });
  let arrears: number | null = null;
  if (input.charges) {
    const balances = new Map<string, number>();
    for (const charge of input.charges.filter(propertyScoped))
      if (statementDate(charge.date) <= to)
        balances.set(
          charge.tenantId,
          add(balances.get(charge.tenantId) ?? 0, nonnegative(charge.amount)),
        );
    for (const receipt of memo)
      if (receipt.date <= to)
        balances.set(
          receipt.tenantId,
          add(balances.get(receipt.tenantId) ?? 0, -receipt.rent),
        );
    arrears = naira(
      [...balances.values()].reduce(
        (total, balance) => add(total, Math.max(0, balance)),
        0,
      ),
    );
  } else
    issue(
      "historical_arrears_unavailable",
      "A complete dated rent-charge ledger is unavailable; historical arrears cannot be verified.",
    );
  const periodMemo = memo.filter((item) => within(item.date));
  const closing =
    invalidCashHistory || opening === null ? null : add(opening, movement);
  const reconciliation =
    closing === null || opening === null ? 0 : closing - opening - movement;
  return {
    from,
    to,
    openingDate: seedDate,
    openingSource: input.opening?.source ?? null,
    openingBalance:
      opening === null || invalidCashHistory ? null : naira(opening),
    closingBalance: closing === null ? null : naira(closing),
    collected: naira(sumKind("rent")),
    fees: naira(-sumKind("fee")),
    deductions: naira(-sumKind("deduction")),
    paidRepairs: naira(-sumKind("repair")),
    remitted: naira(-sumKind("remittance")),
    routedToOwner: naira(-sumKind("owner_direct")),
    periodMovement: naira(movement),
    otherChargesRecorded: naira(
      periodMemo.reduce((total, row) => add(total, row.other), 0),
    ),
    directFeesRecorded: naira(
      periodMemo.reduce((total, row) => add(total, row.directFee), 0),
    ),
    depositsRecorded: naira(
      memo
        .filter((row) => row.date <= to)
        .reduce((total, row) => add(total, row.deposit), 0),
    ),
    arrears,
    pendingReceipts: naira(pendingReceipts),
    pendingRemittances: naira(pendingRemittances),
    estimates: naira(estimates),
    repairsNeedingConfirmation,
    reconciliationDifference: naira(reconciliation),
    lines,
    issues,
    status: issues.length ? "needs_review" : "ready",
  };
}
