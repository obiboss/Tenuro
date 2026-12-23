export type PublicReceiptGeneratorActionState = {
  ok: boolean;
  message: string;
  fieldErrors?: Record<string, string[]>;
  paymentRequired?: boolean;
  receipt?: {
    leadId: string;
    receiptId: string;
    receiptNumber: string;
    landlordFullName: string;
    tenantFullName: string;
    tenantPhoneNumber: string;
    propertyLabel: string;
    totalRentDue?: number;
    balanceOutstanding?: number;
    rentAmount: number;
    paymentDate: string;
    rentPeriodStart: string;
    rentPeriodEnd: string;
    rentDurationMonths: number;
    paymentMethod: string;
    whatsappMessage: string;
    watermarkText: string;
    downloadUrl: string;
    claimUrl: string;
    remainingReceipts: number;
  };
};

export const initialPublicReceiptGeneratorState: PublicReceiptGeneratorActionState =
  {
    ok: false,
    message: "",
  };
