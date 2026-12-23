import { receiptAmountWords, sampleReceipt } from "@/lib/receipt-preview";
type ReceiptPreviewValues = Partial<{
  landlord: string;
  landlordAddress: string;
  tenant: string;
  tenantAddress: string;
  property: string;
  paid: number;
  total: number;
  paymentDate: string;
  start: string;
  end: string;
  method: string;
}>;
export function ReceiptDocumentPreview({
  values,
  compact = false,
}: {
  values?: ReceiptPreviewValues;
  compact?: boolean;
}) {
  const sample = !values;
  const data = values ?? sampleReceipt;
  const money = (n?: number) =>
    n === undefined || !Number.isFinite(n)
      ? "—"
      : new Intl.NumberFormat("en-NG", {
          style: "currency",
          currency: "NGN",
          maximumFractionDigits: 2,
        }).format(n);
  const balance =
    data.total !== undefined && data.paid !== undefined
      ? Math.max(0, data.total - data.paid)
      : undefined;
  return (
    <div
      className={`relative overflow-hidden border border-border-soft bg-white text-[#16243b] shadow-[0_18px_50px_-24px_#14263a55] ${compact ? "p-5 sm:p-7" : "p-6 sm:p-8"}`}
    >
      <div className="flex items-center justify-between border-b-2 border-[#1b4fd8] pb-4">
        <span className="text-xl font-extrabold tracking-tight">
          BOPA
          <span className="ml-2 text-[10px] font-medium tracking-normal text-text-muted">
            PROPERTY RECORDS
          </span>
        </span>
        <span className="border border-primary/25 px-2 py-1 text-[10px] font-bold tracking-widest text-primary">
          {sample ? "SAMPLE" : "DRAFT"}
        </span>
      </div>
      <div className="flex justify-between gap-4 pt-5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.2em] text-text-muted">
            Payment record
          </p>
          <h3 className="mt-1 text-2xl font-extrabold tracking-tight">
            Rent receipt
          </h3>
        </div>
        <p className="text-right text-[10px] leading-5 text-text-muted">
          Receipt number
          <br />
          <strong className="text-[#16243b]">
            {sample ? "SAMPLE-0001" : "Assigned on creation"}
          </strong>
        </p>
      </div>
      <div className="my-5 bg-[#f1f5fc] p-4">
        <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
          Amount received
        </p>
        <p className="mt-1 text-3xl font-extrabold tracking-tight">
          {data.paid === undefined ? "Enter amount paid" : money(data.paid)}
        </p>
        <p className="mt-2 text-[11px] capitalize leading-5 text-text-muted">
          {data.paid === undefined
            ? "Amount in words will appear here"
            : receiptAmountWords(data.paid)}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-5 text-xs leading-5">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wider text-text-muted">
            Received from · tenant
          </p>
          <p className="mt-1 break-words font-bold">{data.tenant || "Tenant name"}</p>
          <p
            className={
              compact ? "hidden" : "break-words text-[10px] text-text-muted"
            }
          >
            {data.tenantAddress || "Address not provided"}
          </p>
        </div>
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wider text-text-muted">
            Received by · landlord
          </p>
          <p className="mt-1 break-words font-bold">{data.landlord || "Landlord name"}</p>
          <p
            className={
              compact ? "hidden" : "break-words text-[10px] text-text-muted"
            }
          >
            {data.landlordAddress || "Address not provided"}
          </p>
        </div>
      </div>
      <dl className="mt-5 divide-y divide-border-soft border-y border-border-soft text-[11px] leading-5">
        {[
          ["Property", data.property || "Property address"],
          ["Payment date", data.paymentDate || "Choose date paid"],
          [
            "Rent period",
            data.start && data.end
              ? `${data.start} to ${data.end}`
              : "Choose start date and duration",
          ],
          ["Method", data.method || "Bank transfer"],
          ["Total rent due", money(data.total)],
          ["Balance outstanding", money(balance)],
        ]
          .filter(
            ([label]) =>
              !compact || !["Method", "Total rent due"].includes(label!),
          )
          .map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2">
              <dt className="shrink-0 text-text-muted">{label}</dt>
              <dd className="max-w-[65%] break-words text-right font-semibold">
                {value}
              </dd>
            </div>
          ))}
      </dl>
      {!compact ? (
        <div className="mt-7">
          <div className="w-32 border-b border-[#9ca8b8] pb-2 font-serif text-xl italic">
            {sample ? "C. Bello" : ""}
          </div>
          <p className="mt-2 text-[9px] text-text-muted">
            Landlord / authorised representative · signature
          </p>
        </div>
      ) : null}
      <p className="mt-5 border-t border-border-soft pt-3 text-[9px] leading-4 text-text-muted">
        {sample
          ? "SAMPLE — Fictional details. Not evidence of payment."
          : "DRAFT — Review all details. Not a valid payment record."}
        <br />
        BOPA does not hold or confirm payments.
      </p>
    </div>
  );
}
