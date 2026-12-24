import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/server/errors/app-error";
import { requireManagerWorkspacePermission } from "@/server/services/manager-staff-access.service";
import { createSupabaseServerClient } from "@/server/supabase/server";
import type {
  ManagerLandlordClientRow,
  ManagerLandlordRemittanceRow,
  ManagerPropertyRow,
  ManagerRentPaymentRow,
  ManagerTenantRow,
  ManagerUnitRow,
} from "@/server/repositories/manager.repository";
import type { ManagerMaintenanceRequestRow } from "@/server/repositories/manager-maintenance.repository";
import type { StatementPayment } from "@/lib/landlord-statement";
import { statementDate, statementKobo } from "@/lib/landlord-statement";
import type {
  StatementDataset,
  StatementPageData,
  StatementRequest,
} from "@/lib/landlord-statement-data";

async function allRows<T>(
  supabase: SupabaseClient,
  table: string,
  organizationId: string,
  landlordId?: string,
): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; offset < 10000000; offset += 1000) {
    let query = supabase
      .from(table)
      .select("*")
      .eq("organization_id", organizationId);
    if (landlordId) query = query.eq("landlord_client_id", landlordId);
    const { data, error } = await query
      .order("id", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw error;
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
  throw new AppError(
    "STATEMENT_TOO_LARGE",
    "This statement is too large to prepare safely. Contact support.",
    422,
  );
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function money(value: unknown): number {
  if (typeof value !== "number" && typeof value !== "string")
    throw new AppError(
      "STATEMENT_AMOUNT_MISSING",
      "A financial record has a missing amount. Review the source record before preparing a statement.",
      422,
    );
  return statementKobo(value) / 100;
}
function custody(row: ManagerRentPaymentRow): StatementPayment["custody"] {
  if (row.payment_receiver === "manager") return "manager";
  if (row.payment_receiver === "landlord") return "landlord";
  if (row.payment_receiver !== "bopa_verified") return "unknown";
  if (row.collection_mode === "manager_collects") return "manager";
  if (row.collection_mode === "automatic_split") return "split";
  if (row.collection_mode === "landlord_direct") return "landlord";
  return "unknown";
}

export async function getLandlordStatementPageData(
  input: StatementRequest = {},
): Promise<StatementPageData> {
  const { access } = await requireManagerWorkspacePermission("reports.view");
  const organization = access.organization;
  const companyName = organization.organization_name?.trim();
  if (!companyName)
    throw new AppError(
      "STATEMENT_COMPANY_NAME_REQUIRED",
      "Add your company name in Settings before preparing a landlord statement.",
      422,
    );
  const supabase = await createSupabaseServerClient();
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  let dateFrom: string, dateTo: string;
  try {
    dateFrom = statementDate(input.dateFrom || today.slice(0, 7) + "-01");
    dateTo = statementDate(input.dateTo || today);
    if (dateFrom > dateTo)
      throw new Error("The end date cannot be before the start date.");
    if (input.opening) {
      statementDate(input.opening.date);
      money(input.opening.amount);
      if (input.opening.date > dateFrom)
        throw new Error(
          "Opening balance date must be on or before the period start.",
        );
    }
  } catch (error) {
    throw new AppError(
      "STATEMENT_INPUT_INVALID",
      error instanceof Error ? error.message : "Review the statement dates.",
      400,
    );
  }
  const landlords = (
    await allRows<ManagerLandlordClientRow>(
      supabase,
      "manager_landlord_clients",
      organization.id,
    )
  ).filter((row) => row.organization_id === organization.id);
  const selected = input.landlordClientId
    ? landlords.find((row) => row.id === input.landlordClientId)
    : (landlords.find((row) => row.status === "active") ?? landlords[0]);
  if (input.landlordClientId && !selected)
    throw new AppError(
      "STATEMENT_OWNER_NOT_FOUND",
      "This owner is not linked to your company.",
      404,
    );
  const request = {
    ...input,
    dateFrom,
    dateTo,
    landlordClientId: selected?.id ?? null,
  };
  const landlordOptions = landlords.map((row) => ({
    id: row.id,
    name: row.landlord_name,
  }));
  if (!selected) return { landlordOptions, dataset: null, request };
  const [properties, tenants, units, payments, remittances, repairs] =
    await Promise.all([
      allRows<ManagerPropertyRow>(
        supabase,
        "manager_properties",
        organization.id,
        selected.id,
      ),
      allRows<ManagerTenantRow>(
        supabase,
        "manager_tenants",
        organization.id,
        selected.id,
      ),
      allRows<ManagerUnitRow>(
        supabase,
        "manager_units",
        organization.id,
        selected.id,
      ),
      allRows<ManagerRentPaymentRow>(
        supabase,
        "manager_rent_payments",
        organization.id,
        selected.id,
      ),
      allRows<ManagerLandlordRemittanceRow>(
        supabase,
        "manager_landlord_remittances",
        organization.id,
        selected.id,
      ),
      allRows<ManagerMaintenanceRequestRow>(
        supabase,
        "manager_maintenance_requests",
        organization.id,
        selected.id,
      ),
    ]);
  if (
    input.propertyId &&
    !properties.some(
      (row) =>
        row.id === input.propertyId &&
        row.organization_id === organization.id &&
        row.landlord_client_id === selected.id,
    )
  )
    throw new AppError(
      "STATEMENT_PROPERTY_NOT_FOUND",
      "This property is not linked to the selected owner.",
      404,
    );
  // Defense in depth: never trust a repository/mock result outside its requested scope.
  const owned = (row: {
    organization_id: string;
    landlord_client_id: string;
  }) =>
    row.organization_id === organization.id &&
    row.landlord_client_id === selected.id;
  const propertyIds = new Set(properties.filter(owned).map((row) => row.id));
  const scoped = (row: {
    organization_id: string;
    landlord_client_id: string;
    property_id: string;
  }) => owned(row) && propertyIds.has(row.property_id);
  const tenantNames = new Map(
    tenants.filter(scoped).map((row) => [row.id, row.full_name]),
  );
  const unitNames = new Map(
    units.filter(scoped).map((row) => [row.id, row.unit_label]),
  );
  const dataset: StatementDataset = {
    organization: {
      id: organization.id,
      name: companyName,
      phone: organization.organization_phone,
      email: organization.organization_email,
    },
    landlord: {
      id: selected.id,
      name: selected.landlord_name,
      phone: selected.landlord_phone,
    },
    properties: properties.filter(owned).map((row) => ({
      id: row.id,
      name: row.property_name,
      address: row.property_address,
      status: row.status,
    })),
    payments: payments.filter(scoped).map((row) => {
      const metadata = record(row.metadata);
      const items = Array.isArray(row.service_charge_items_snapshot)
        ? row.service_charge_items_snapshot
        : [];
      const deposit =
        items
          .filter((item) =>
            ["caution_deposit", "security_deposit"].includes(
              String(item.code ?? "").toLowerCase(),
            ),
          )
          .reduce((sum, item) => sum + statementKobo(item.amount), 0) / 100;
      const deductions =
        (statementKobo((metadata.bopa_platform_fee as number) ?? 0) +
          statementKobo((metadata.paystack_charge as number) ?? 0)) /
        100;
      const snapshotNet =
        statementKobo(row.base_rent_amount) +
        statementKobo(row.service_charge_amount) -
        statementKobo(row.management_fee_amount) -
        statementKobo(deductions);
      return {
        organizationId: row.organization_id,
        landlordId: row.landlord_client_id,
        propertyId: row.property_id,
        id: row.id,
        tenantId: row.tenant_id,
        label: `${tenantNames.get(row.tenant_id) ?? "Former tenant"} · ${unitNames.get(row.unit_id) ?? "Unit"}`,
        date: row.payment_date,
        rent: money(row.base_rent_amount),
        otherCharges: money(row.service_charge_amount),
        deposit,
        fee: money(row.management_fee_amount),
        sourceIssue:
          snapshotNet !== statementKobo(row.landlord_net_amount)
            ? "A receipt's rent, charges, saved fee and net amount do not reconcile. Review the source record."
            : undefined,
        deductions,
        custody: custody(row),
        status: row.status,
        reversedAt: row.reversed_at,
        originallyAccepted:
          Boolean(row.verified_at) ||
          (row.collection_mode === "manager_collects" &&
            row.payment_receiver === "manager"),
        reference: row.payment_reference,
        feeDescription:
          row.management_fee_type === "percentage"
            ? `Recorded fee · ${row.management_fee_value}% agreement`
            : `Recorded flat fee · ₦${row.management_fee_value}`,
      };
    }),
    remittances: remittances.filter(owned).map((row) => ({
      organizationId: row.organization_id,
      landlordId: row.landlord_client_id,
      propertyId:
        typeof row.metadata?.property_id === "string"
          ? row.metadata.property_id
          : null,
      id: row.id,
      date: row.remittance_date,
      amount: money(row.amount_remitted),
      status: row.status,
      reversedAt: row.reversed_at,
      originallyAccepted:
        Boolean(row.confirmed_at) ||
        row.metadata?.source === "bopa_manager_manual_landlord_remittance",
      reference: row.payment_reference,
    })),
    repairs: repairs.filter(scoped).map((row) => ({
      organizationId: row.organization_id,
      landlordId: row.landlord_client_id,
      propertyId: row.property_id,
      id: row.id,
      label: row.issue_title,
      reportedDate: row.reported_date,
      actualCost: money(row.actual_cost),
      estimate: money(row.estimated_cost),
      cancelled: row.status === "cancelled",
    })),
    units: units.filter(scoped).map((row) => ({
      id: row.id,
      propertyId: row.property_id,
      label: row.unit_label,
      status: row.status,
    })),
    currentTenants: tenants
      .filter(scoped)
      .filter(
        (row) => row.status === "active" || row.status === "eviction_notice",
      )
      .map((row) => ({
        id: row.id,
        propertyId: row.property_id,
        unitId: row.unit_id,
        name: row.full_name,
        unit: unitNames.get(row.unit_id) ?? "Unit",
        balance: money(row.current_balance),
        nextDue: row.next_rent_due_date,
      })),
    capturedDate: today,
    version: "",
  };
  dataset.version = createHash("sha256")
    .update(JSON.stringify(dataset))
    .digest("hex");
  if (input.dataVersion && input.dataVersion !== dataset.version)
    throw new AppError(
      "STATEMENT_RECORDS_CHANGED",
      "Records changed. Refresh the statement before downloading.",
      409,
    );
  return { landlordOptions, dataset, request };
}
