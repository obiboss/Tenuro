import type { LandlordStatement } from "./landlord-statement";

export function statementMoney(value: number | null) {
  return value === null
    ? "Not confirmed"
    : new Intl.NumberFormat("en-NG", {
        style: "currency",
        currency: "NGN",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value === 0 ? 0 : value);
}
export function statementDisplayDate(value: string) {
  return new Intl.DateTimeFormat("en-NG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value.slice(0, 10) + "T00:00:00Z"));
}
export function statementSummaryRows(statement: LandlordStatement) {
  return [
    { label: "Opening balance", value: statement.openingBalance },
    { label: "Rent collected", value: statement.collected },
    { label: "Management fees deducted", value: -statement.fees },
    { label: "Paid, approved repairs", value: -statement.paidRepairs },
    { label: "Completed remittances", value: -statement.remitted },
    ...(statement.deductions
      ? [
          {
            label: "Recorded processing deductions",
            value: -statement.deductions,
          },
        ]
      : []),
    ...(statement.routedToOwner
      ? [
          {
            label: "Paid directly / routed to owner",
            value: -statement.routedToOwner,
          },
        ]
      : []),
    { label: "Closing held balance", value: statement.closingBalance },
  ];
}
