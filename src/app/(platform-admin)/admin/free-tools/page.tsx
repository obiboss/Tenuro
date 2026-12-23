import { AdminFreeToolsControls } from "@/components/platform-admin/admin-free-tools-controls";
import { AdminFreeToolsOverview } from "@/components/platform-admin/admin-free-tools-overview";
import { parseAdminFreeToolsFilters } from "@/lib/admin-free-tools-filters";
import { PageHeader } from "@/components/ui/page-header";
import {
  getPlatformAdminFreeToolsReport,
  getPublicDocumentIdentityLinkingSetting,
  parsePlatformAdminFreeToolsPeriod,
  parsePlatformAdminFreeToolsProduct,
} from "@/server/services/platform-admin-free-tools.service";
import { requirePlatformAdminPage } from "@/server/services/platform-admin.service";

type PlatformAdminFreeToolsPageProps = {
  searchParams: Promise<{
    period?: string;
    product?: string;
    start?: string;
    end?: string;
    view?: string;
  }>;
};

export default async function PlatformAdminFreeToolsPage({
  searchParams,
}: PlatformAdminFreeToolsPageProps) {
  await requirePlatformAdminPage();
  const params = await searchParams;
  const filters = parseAdminFreeToolsFilters(params);
  const periodDays = parsePlatformAdminFreeToolsPeriod(params.period);
  const product = parsePlatformAdminFreeToolsProduct(params.product);
  const [report, identityLinking] = await Promise.all([
    getPlatformAdminFreeToolsReport({
      ...filters,
      periodDays,
      product,
      page: 1,
      pageSize: 10,
    }),
    getPublicDocumentIdentityLinkingSetting(),
  ]);

  return (
    <div className="mx-auto max-w-6xl">
      {(params.start || params.end) && !filters.start ? (
        <p
          role="alert"
          className="mb-4 rounded-button bg-warning-soft p-3 text-sm text-warning"
        >
          Choose valid start and end dates, up to 366 days apart. The rolling
          period is shown until a valid range is selected.
        </p>
      ) : null}
      <PageHeader
        title="Free tools"
        description="See usage, payments and free-credit conversion for public document tools."
        action={
          <AdminFreeToolsControls periodDays={periodDays} product={product} />
        }
      />
      <AdminFreeToolsOverview
        report={report}
        filters={filters}
        identityLinkingEnabled={identityLinking.enabled}
      />
    </div>
  );
}
