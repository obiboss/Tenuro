import type {
  LandlordStatement,
  PaidRepairConfirmation,
  StatementPayment,
  StatementRemittance,
  StatementRepair,
} from "./landlord-statement";

export type StatementRequest = {
  landlordClientId?: string | null;
  propertyId?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  opening?: { date: string; amount: number } | null;
  repairConfirmations?: PaidRepairConfirmation[];
  dataVersion?: string;
};
export type StatementDataset = {
  organization: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
  };
  landlord: { id: string; name: string; phone: string | null };
  properties: { id: string; name: string; address: string; status: string }[];
  payments: StatementPayment[];
  remittances: StatementRemittance[];
  repairs: StatementRepair[];
  units: { id: string; propertyId: string; label: string; status: string }[];
  currentTenants: {
    id: string;
    propertyId: string;
    unitId: string;
    name: string;
    unit: string;
    balance: number;
    nextDue: string | null;
  }[];
  capturedDate: string;
  version: string;
};
export type StatementPageData = {
  landlordOptions: { id: string; name: string }[];
  dataset: StatementDataset | null;
  request: StatementRequest & { dateFrom: string; dateTo: string };
};
export type StatementPreview = {
  dataset: StatementDataset;
  request: StatementPageData["request"];
  statement: LandlordStatement;
};
