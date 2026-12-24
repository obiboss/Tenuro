import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { ManagerLandlordStatementWorkspace } from "@/components/manager/manager-landlord-statement-workspace";
import { getLandlordStatementPageData } from "@/server/services/landlord-statement-data.service";
import { isAppError } from "@/server/errors/app-error";

export type ManagerReportsPageProps = {
  searchParams: Promise<{
    landlordClientId?: string;
    propertyId?: string;
    dateFrom?: string;
    dateTo?: string;
  }>;
};

export default async function ManagerReportsPage({
  searchParams,
}: ManagerReportsPageProps) {
  const params = await searchParams;
  let data: Awaited<ReturnType<typeof getLandlordStatementPageData>>;
  try {
    data = await getLandlordStatementPageData(params);
  } catch (error) {
    unstable_rethrow(error);
    if (!isAppError(error)) throw error;
    return (
      <section
        role="alert"
        className="rounded-2xl border border-border-soft bg-white p-6"
      >
        <h1 className="text-xl font-extrabold text-text-strong">
          Statement unavailable
        </h1>
        <p className="mt-3 text-sm text-text-muted">{error.userMessage}</p>
        <Link
          href="/manager/reports"
          prefetch={false}
          className="mt-5 inline-block font-bold text-primary"
        >
          Return to statements
        </Link>
      </section>
    );
  }
  return (
    <ManagerLandlordStatementWorkspace
      key={data.dataset?.landlord.id ?? "empty"}
      data={data}
    />
  );
}
