import { calculateLandlordStatement } from "./landlord-statement";
import type {
  StatementDataset,
  StatementPageData,
  StatementPreview,
} from "./landlord-statement-data";

export function previewLandlordStatement(
  dataset: StatementDataset,
  request: StatementPageData["request"],
): StatementPreview {
  if (
    request.landlordClientId &&
    request.landlordClientId !== dataset.landlord.id
  )
    throw new Error(
      "Select this owner's records before generating the statement.",
    );
  const properties = request.propertyId
    ? dataset.properties.filter((row) => row.id === request.propertyId)
    : dataset.properties;
  if (!properties.length)
    throw new Error("The selected property is not linked to this owner.");
  if (
    request.repairConfirmations?.some(
      (row) => row.paid && row.date && row.date > dataset.capturedDate,
    )
  )
    throw new Error("A completed repair payment cannot have a future date.");
  return {
    dataset,
    request: {
      ...request,
      landlordClientId: dataset.landlord.id,
      propertyId: request.propertyId || null,
      dataVersion: dataset.version,
    },
    statement: calculateLandlordStatement({
      organizationId: dataset.organization.id,
      landlordId: dataset.landlord.id,
      propertyIds: properties.map((row) => row.id),
      includeUnallocatedRemittances: !request.propertyId,
      from: request.dateFrom,
      to: request.dateTo,
      opening: request.opening
        ? {
            ...request.opening,
            source: "Opening balance confirmed for this statement",
          }
        : null,
      payments: dataset.payments,
      remittances: dataset.remittances,
      repairs: dataset.repairs,
      repairConfirmations: request.repairConfirmations ?? [],
    }),
  };
}
