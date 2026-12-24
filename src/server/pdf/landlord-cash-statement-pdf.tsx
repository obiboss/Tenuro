import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { StatementPreview } from "@/lib/landlord-statement-data";
import {
  statementDisplayDate,
  statementSummaryRows,
} from "@/lib/landlord-statement-format";

const styles = StyleSheet.create({
  page: {
    padding: 32,
    paddingBottom: 45,
    fontFamily: "Helvetica",
    fontSize: 9,
    color: "#172033",
  },
  brand: { fontSize: 19, fontFamily: "Helvetica-Bold", color: "#102653" },
  muted: { color: "#64748B", fontSize: 8, lineHeight: 1.5, marginTop: 4 },
  hero: {
    marginTop: 15,
    backgroundColor: "#102653",
    padding: 16,
    borderRadius: 8,
  },
  title: { fontSize: 16, color: "white", fontFamily: "Helvetica-Bold" },
  light: { color: "#E1EBFF", marginTop: 6, lineHeight: 1.5 },
  closing: {
    fontSize: 23,
    color: "white",
    fontFamily: "Helvetica-Bold",
    marginTop: 8,
  },
  heading: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    marginTop: 18,
    marginBottom: 8,
  },
  row: {
    flexDirection: "row",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E3E9F2",
    paddingVertical: 7,
  },
  description: { flex: 1, lineHeight: 1.4 },
  amount: { width: 125, textAlign: "right", fontFamily: "Helvetica-Bold" },
  date: { width: 66 },
  note: {
    padding: 10,
    backgroundColor: "#F5F7FA",
    marginTop: 10,
    borderRadius: 6,
    lineHeight: 1.5,
    fontSize: 8,
  },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 32,
    right: 32,
    fontSize: 8,
    color: "#64748B",
    flexDirection: "row",
    justifyContent: "space-between",
  },
});
function money(value: number | null) {
  return value === null
    ? "Not confirmed"
    : `NGN ${new Intl.NumberFormat("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value === 0 ? 0 : value)}`;
}
export function LandlordCashStatementPdf({
  preview,
}: {
  preview: StatementPreview;
}) {
  const { statement, dataset, request } = preview;
  const property = request.propertyId
    ? dataset.properties.find((row) => row.id === request.propertyId)
    : null;
  return (
    <Document
      title={`Landlord statement - ${dataset.landlord.name}`}
      author={dataset.organization.name}
      subject="Owner rent cash statement"
    >
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>{dataset.organization.name}</Text>
        <Text style={styles.muted}>
          {[dataset.organization.phone, dataset.organization.email]
            .filter(Boolean)
            .join(" | ")}
        </Text>
        <View style={styles.hero} wrap={false}>
          <Text style={styles.title}>Landlord statement</Text>
          <Text style={styles.light}>{dataset.landlord.name}</Text>
          <Text style={styles.light}>
            {statementDisplayDate(statement.from)} to{" "}
            {statementDisplayDate(statement.to)}
          </Text>
          <Text style={styles.light}>
            {property
              ? `${property.name} - ${property.address}`
              : `All owner's properties (${dataset.properties.length})`}
          </Text>
          <Text style={[styles.light, { marginTop: 14 }]}>
            Closing held balance
          </Text>
          <Text style={styles.closing}>{money(statement.closingBalance)}</Text>
          <Text style={styles.light}>
            {statement.status === "ready"
              ? "Ready for review"
              : "Needs confirmation - see review notes"}
          </Text>
        </View>
        <Text style={styles.heading}>Cash reconciliation</Text>
        {statementSummaryRows(statement).map((row) => (
          <View key={row.label} style={styles.row} wrap={false}>
            <Text style={styles.description}>{row.label}</Text>
            <Text style={styles.amount}>{money(row.value)}</Text>
          </View>
        ))}
        {request.opening ? (
          <Text style={styles.muted}>
            Opening anchor: {money(request.opening.amount)} at the start of{" "}
            {statementDisplayDate(request.opening.date)}. Earlier recorded
            movements are carried forward to the selected period. Confirmed for
            this statement; not a change to company records.
          </Text>
        ) : (
          <Text style={styles.muted}>
            An opening held balance has not been confirmed. Period movements are
            shown; a closing cash balance is not assumed.
          </Text>
        )}
        <Text style={styles.heading}>Separate from rent held</Text>
        {[
          { label: "Tenant arrears at period end", value: statement.arrears },
          {
            label: "Deposits in recorded receipts",
            value: statement.depositsRecorded,
          },
          {
            label: "Transfers awaiting confirmation (not deducted)",
            value: statement.pendingRemittances,
          },
          {
            label: "Unconfirmed receipts (not collected)",
            value: statement.pendingReceipts,
          },
          {
            label: "Estimated work (not deducted)",
            value: statement.estimates,
          },
          {
            label: "Other charges recorded (not rent)",
            value: statement.otherChargesRecorded,
          },
          ...(statement.directFeesRecorded
            ? [
                {
                  label:
                    "Fees on owner-received rent (not deducted from held funds)",
                  value: statement.directFeesRecorded,
                },
              ]
            : []),
        ].map((row) => (
          <View key={row.label} style={styles.row} wrap={false}>
            <Text style={styles.description}>{row.label}</Text>
            <Text style={styles.amount}>{money(row.value)}</Text>
          </View>
        ))}
        {statement.issues.length ? (
          <View style={styles.note}>
            <Text style={{ fontFamily: "Helvetica-Bold", marginBottom: 4 }}>
              Review notes
            </Text>
            {statement.issues.map((issue, index) => (
              <Text key={issue.code + index} style={{ marginTop: 4 }}>
                {issue.message}
                {issue.reference
                  ? ` (Record ...${issue.reference.slice(-8)})`
                  : ""}
              </Text>
            ))}
          </View>
        ) : null}
        <Text style={styles.heading}>Traceable cash movements</Text>
        <View style={styles.row} wrap={false}>
          <Text style={styles.date}>Date</Text>
          <Text style={styles.description}>Transaction / reference</Text>
          <Text style={styles.amount}>Cash movement</Text>
        </View>
        {statement.lines.length ? (
          statement.lines.map((line) => (
            <View key={line.id} style={styles.row} wrap={false}>
              <Text style={styles.date}>{statementDisplayDate(line.date)}</Text>
              <View style={styles.description}>
                <Text>
                  {line.label.replaceAll("₦", "NGN ")}
                  {line.reversal ? " - Reversal" : ""}
                </Text>
                <Text style={styles.muted}>
                  {line.reference ??
                    `Record ...${line.id.split(":")[0].slice(-8)}`}
                </Text>
                <Text style={styles.muted}>
                  Held after entry: {money(line.runningBalance)}
                </Text>
              </View>
              <Text style={styles.amount}>{money(line.amount)}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.muted}>
            No completed cash movements in this period.
          </Text>
        )}
        <Text style={styles.heading}>Current tenant records</Text>
        <Text style={styles.muted}>
          Snapshot as at {statementDisplayDate(dataset.capturedDate)}. These
          figures are not a historical arrears ledger.
        </Text>
        {dataset.currentTenants
          .filter(
            (tenant) =>
              !request.propertyId || tenant.propertyId === request.propertyId,
          )
          .map((tenant) => (
            <View key={tenant.id} style={styles.row} wrap={false}>
              <Text style={styles.description}>
                {tenant.name} - {tenant.unit}
              </Text>
              <Text style={styles.amount}>{money(tenant.balance)}</Text>
            </View>
          ))}
        <Text style={styles.note}>
          Fees use each saved collection&apos;s contractual snapshot. Only paid,
          approved repair confirmations are deducted; an estimate or resolved
          job is not proof of payment. Repair confirmations apply to this
          statement only. Deposits and other charges are separate from the rent
          balance.
        </Text>
        <View fixed style={styles.footer}>
          <Text>Powered by BOPA</Text>
          <Text>Private owner statement | NGN</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `${pageNumber} / ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}
