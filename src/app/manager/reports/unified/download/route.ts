import { pdf } from "@react-pdf/renderer";
import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { LandlordCashStatementPdf } from "@/server/pdf/landlord-cash-statement-pdf";
import { getLandlordStatementPageData } from "@/server/services/landlord-statement-data.service";
import { landlordStatementRequestSchema } from "@/server/validators/landlord-statement.schema";
import { previewLandlordStatement } from "@/lib/landlord-statement-preview";
import type { StatementRequest } from "@/lib/landlord-statement-data";
import { isAppError } from "@/server/errors/app-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function render(input: StatementRequest) {
  const data = await getLandlordStatementPageData(input);
  if (!data.dataset?.properties.length)
    return NextResponse.json(
      { message: "Select an owner with a property before downloading." },
      { status: 400 },
    );
  const preview = previewLandlordStatement(data.dataset, data.request);
  const blob = await pdf(LandlordCashStatementPdf({ preview })).toBlob();
  return new NextResponse(await blob.arrayBuffer(), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="landlord-statement-${preview.statement.from}-to-${preview.statement.to}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
function failure(error: unknown) {
  unstable_rethrow(error);
  return NextResponse.json(
    {
      message: isAppError(error)
        ? error.userMessage
        : "The statement could not be prepared. Review the selected records.",
    },
    { status: isAppError(error) ? error.status : 400 },
  );
}
export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams;
    return await render(
      landlordStatementRequestSchema.parse({
        landlordClientId: query.get("landlordClientId"),
        propertyId: query.get("propertyId"),
        dateFrom: query.get("dateFrom") || undefined,
        dateTo: query.get("dateTo") || undefined,
      }),
    );
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return NextResponse.json(
        { message: "Open the statement in BOPA before downloading." },
        { status: 403 },
      );
    if (Number(request.headers.get("content-length") ?? 0) > 100000)
      return NextResponse.json(
        { message: "The statement request is too large." },
        { status: 413 },
      );
    const body: unknown = await request.json();
    const parsed = landlordStatementRequestSchema.parse(body);
    if (!parsed.dataVersion)
      return NextResponse.json(
        { message: "Generate a fresh preview before downloading." },
        { status: 400 },
      );
    return await render(parsed);
  } catch (error) {
    return failure(error);
  }
}
