import assert from "node:assert/strict";
import {
  calculateLandlordStatement,
  statementDate,
  statementEventDate,
  statementKobo,
  type StatementInput,
  type StatementPayment,
} from "./landlord-statement";

const scope = {
  organizationId: "firm-a",
  landlordId: "owner-a",
  propertyId: "house-a",
};
function payment(overrides: Partial<StatementPayment> = {}): StatementPayment {
  return {
    ...scope,
    id: "rent-jan",
    tenantId: "tenant-a",
    label: "January rent · Flat 1",
    date: "2027-01-10",
    rent: 900000,
    otherCharges: 100000,
    deposit: 100000,
    fee: 90000,
    deductions: 0,
    custody: "manager",
    status: "recorded",
    originallyAccepted: true,
    reversedAt: null,
    reference: "RENT-JAN",
    feeDescription: "Recorded contractual fee: 10%",
    ...overrides,
  };
}
function fixture(overrides: Partial<StatementInput> = {}): StatementInput {
  return {
    organizationId: scope.organizationId,
    landlordId: scope.landlordId,
    propertyIds: [scope.propertyId],
    includeUnallocatedRemittances: true,
    from: "2027-01-01",
    to: "2027-01-31",
    opening: {
      amount: 120000,
      date: "2027-01-01",
      source: "Manager-confirmed opening",
    },
    payments: [
      payment(),
      payment({
        id: "arrears-feb",
        date: "2027-02-03",
        rent: 300000,
        fee: 30000,
        otherCharges: 0,
        deposit: 0,
        label: "Previous arrears received",
      }),
    ],
    remittances: [
      {
        ...scope,
        id: "transfer-jan",
        date: "2027-01-20",
        amount: 500000,
        status: "recorded",
        reversedAt: null,
        originallyAccepted: true,
        reference: "JAN-TRANSFER",
      },
      {
        ...scope,
        id: "transfer-pending",
        date: "2027-01-22",
        amount: 100000,
        status: "pending_confirmation",
        reversedAt: null,
        originallyAccepted: false,
        reference: null,
      },
      {
        ...scope,
        id: "transfer-feb",
        date: "2027-02-09",
        amount: 100000,
        status: "confirmed",
        reversedAt: null,
        originallyAccepted: true,
        reference: "FEB-TRANSFER",
      },
    ],
    repairs: [
      {
        ...scope,
        id: "repair-jan",
        label: "Approved plumbing",
        reportedDate: "2027-01-02",
        actualCost: 60000,
        estimate: 60000,
        cancelled: false,
      },
      {
        ...scope,
        id: "repair-feb",
        label: "Approved roof repair",
        reportedDate: "2027-01-25",
        actualCost: 80000,
        estimate: 95000,
        cancelled: false,
      },
    ],
    repairConfirmations: [
      {
        repairId: "repair-jan",
        paid: true,
        approved: true,
        date: "2027-01-12",
      },
      {
        repairId: "repair-feb",
        paid: true,
        approved: true,
        date: "2027-02-05",
      },
    ],
    charges: [
      {
        ...scope,
        id: "annual-bill",
        tenantId: "tenant-a",
        date: "2027-01-01",
        amount: 1200000,
      },
    ],
    ...overrides,
  };
}

const january = calculateLandlordStatement(fixture());
assert.equal(january.openingBalance, 120000);
assert.equal(january.collected, 900000);
assert.equal(january.fees, 90000);
assert.equal(january.paidRepairs, 60000);
assert.equal(january.remitted, 500000);
assert.equal(january.closingBalance, 370000);
assert.equal(january.arrears, 300000);
assert.equal(january.depositsRecorded, 100000);
assert.equal(january.estimates, 95000);
assert.equal(january.pendingRemittances, 100000);
assert.equal(january.reconciliationDifference, 0);
assert.equal(january.status, "ready");

const february = calculateLandlordStatement(
  fixture({ from: "2027-02-01", to: "2027-02-28" }),
);
assert.equal(february.openingBalance, 370000);
assert.equal(february.collected, 300000);
assert.equal(february.fees, 30000);
assert.equal(february.paidRepairs, 80000);
assert.equal(february.remitted, 100000);
assert.equal(february.closingBalance, 460000);
assert.equal(february.arrears, 0);
assert.equal(february.depositsRecorded, 100000);
assert.equal(
  calculateLandlordStatement(fixture({ from: "2027-03-01", to: "2027-03-31" }))
    .openingBalance,
  460000,
);

const differentContract = calculateLandlordStatement(
  fixture({
    payments: [
      payment({ fee: 45000, feeDescription: "Recorded 5% contractual fee" }),
    ],
  }),
);
assert.equal(differentContract.fees, 45000);
assert.equal(differentContract.closingBalance, 415000);
const flat = calculateLandlordStatement(
  fixture({
    payments: [payment({ fee: 12500, feeDescription: "Recorded flat fee" })],
  }),
);
assert.equal(flat.fees, 12500);

const noOpening = calculateLandlordStatement(fixture({ opening: null }));
assert.equal(noOpening.openingBalance, null);
assert.equal(noOpening.closingBalance, null);
assert.ok(noOpening.issues.some((issue) => issue.code === "opening_missing"));
const noExpenseProof = calculateLandlordStatement(
  fixture({ repairConfirmations: [] }),
);
assert.equal(noExpenseProof.paidRepairs, 0);
assert.deepEqual(noExpenseProof.repairsNeedingConfirmation.sort(), [
  "repair-feb",
  "repair-jan",
]);
assert.equal(noExpenseProof.status, "needs_review");
const unpaid = calculateLandlordStatement(
  fixture({
    repairConfirmations: fixture().repairConfirmations.map((row) => ({
      ...row,
      paid: false,
      date: null,
    })),
  }),
);
assert.equal(unpaid.paidRepairs, 0);
const unapproved = calculateLandlordStatement(
  fixture({
    repairConfirmations: [
      {
        repairId: "repair-jan",
        paid: true,
        approved: false,
        date: "2027-01-12",
      },
    ],
  }),
);
assert.equal(unapproved.closingBalance, null);

const crossScope = fixture();
crossScope.payments.push(
  payment({ id: "other-owner", landlordId: "owner-b", rent: 999999999 }),
);
crossScope.payments.push(
  payment({ id: "other-firm", organizationId: "firm-b", rent: 999999999 }),
);
crossScope.remittances.push({
  ...crossScope.remittances[0],
  id: "other-firm-remittance",
  organizationId: "firm-b",
  amount: 999999999,
});
assert.equal(
  calculateLandlordStatement(crossScope).closingBalance,
  january.closingBalance,
);
assert.throws(
  () =>
    calculateLandlordStatement(
      fixture({
        repairConfirmations: [
          {
            repairId: "someone-elses-repair",
            paid: true,
            approved: true,
            date: "2027-01-12",
          },
        ],
      }),
    ),
  /outside/,
);
const ownerWide = fixture();
ownerWide.remittances[0].propertyId = null;
assert.equal(calculateLandlordStatement(ownerWide).closingBalance, 370000);
assert.equal(
  calculateLandlordStatement({
    ...ownerWide,
    includeUnallocatedRemittances: false,
  }).closingBalance,
  null,
);

const reversed = fixture({
  payments: [
    payment({ status: "reversed", reversedAt: "2027-02-04T12:00:00Z" }),
  ],
});
assert.equal(calculateLandlordStatement(reversed).closingBalance, 370000);
const febReversal = calculateLandlordStatement({
  ...reversed,
  from: "2027-02-01",
  to: "2027-02-28",
});
assert.equal(febReversal.collected, -900000);
assert.equal(febReversal.fees, -90000);
assert.equal(febReversal.closingBalance, -620000);
assert.equal(febReversal.depositsRecorded, 0);
const reversedTransfer = fixture();
reversedTransfer.remittances[0] = {
  ...reversedTransfer.remittances[0],
  status: "reversed",
  reversedAt: "2027-02-10",
};
assert.equal(
  calculateLandlordStatement({
    ...reversedTransfer,
    from: "2027-02-01",
    to: "2027-02-28",
  }).closingBalance,
  960000,
);
const missingReversalDate = calculateLandlordStatement(
  fixture({ payments: [payment({ status: "reversed", reversedAt: null })] }),
);
assert.equal(missingReversalDate.closingBalance, null);
const badReversalDate = calculateLandlordStatement(
  fixture({
    payments: [payment({ status: "reversed", reversedAt: "2026-12-01" })],
  }),
);
assert.equal(badReversalDate.collected, 0);

const direct = calculateLandlordStatement(
  fixture({
    payments: [payment({ custody: "landlord" })],
    repairs: [],
    repairConfirmations: [],
    remittances: [],
  }),
);
assert.equal(direct.periodMovement, 0);
assert.equal(direct.routedToOwner, 900000);
const split = calculateLandlordStatement(
  fixture({
    payments: [payment({ custody: "split" })],
    repairs: [],
    repairConfirmations: [],
    remittances: [],
  }),
);
assert.equal(split.periodMovement, 0);
assert.equal(split.routedToOwner, 810000);
assert.equal(
  calculateLandlordStatement(
    fixture({ payments: [payment({ custody: "unknown" })] }),
  ).closingBalance,
  null,
);
assert.equal(
  calculateLandlordStatement(
    fixture({ payments: [payment({ status: "pending_confirmation" })] }),
  ).collected,
  0,
);
assert.equal(
  calculateLandlordStatement(fixture({ charges: undefined })).arrears,
  null,
);
assert.throws(
  () =>
    calculateLandlordStatement(fixture({ payments: [payment(), payment()] })),
  /Duplicate payment/,
);
assert.throws(
  () => calculateLandlordStatement(fixture({ from: "2027-02-30" })),
  /calendar/,
);
assert.throws(
  () =>
    calculateLandlordStatement(
      fixture({ from: "2027-02-01", to: "2027-01-31" }),
    ),
  /end date/,
);
assert.throws(
  () =>
    calculateLandlordStatement(
      fixture({
        opening: { amount: 0, date: "2027-02-01", source: "confirmed" },
      }),
    ),
  /Opening balance date/,
);
assert.throws(() => statementKobo(Infinity), /finite/);
assert.equal(statementKobo("0.105"), 11);
assert.equal(statementKobo("-0.105"), -11);
assert.equal(statementDate("2028-02-29"), "2028-02-29");
assert.equal(statementEventDate("2027-01-31T23:30:00Z"), "2027-02-01");
const cents = calculateLandlordStatement(
  fixture({
    opening: { date: "2027-01-01", amount: -1.01, source: "confirmed" },
    payments: [payment({ rent: 0.3, fee: 0.1, otherCharges: 0, deposit: 0 })],
    remittances: [],
    repairs: [],
    repairConfirmations: [],
    charges: [],
  }),
);
assert.equal(cents.closingBalance, -0.81);
assert.equal(
  january.otherChargesRecorded,
  0,
  "A deposit is not also listed as another charge",
);
assert.equal(
  january.lines[0].kind,
  "rent",
  "Receipt precedes its fee on the same date",
);
assert.equal(january.lines[1].kind, "fee");
assert.equal(calculateLandlordStatement(fixture({payments:[payment({custody:"landlord"})]})).directFeesRecorded, 90000);
console.log(
  "PASS: January 370,000; February 460,000; March opening 460,000. Cash/status/scope/reversals/dates/rounding and missing-evidence assertions passed.",
);
