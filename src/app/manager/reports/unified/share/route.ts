import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getLandlordStatementPageData } from "@/server/services/landlord-statement-data.service";
import { previewLandlordStatement } from "@/lib/landlord-statement-preview";
import {
  statementDisplayDate,
  statementMoney,
  statementSummaryRows,
} from "@/lib/landlord-statement-format";
import { buildWaMeUrl } from "@/server/utils/whatsapp";
import { isAppError } from "@/server/errors/app-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams;
    const data = await getLandlordStatementPageData({
      landlordClientId: query.get("landlordClientId"),
      propertyId: query.get("propertyId"),
      dateFrom: query.get("dateFrom"),
      dateTo: query.get("dateTo"),
    });
    if (!data.dataset?.properties.length)
      return NextResponse.json(
        { message: "Select an owner with a property before sharing." },
        { status: 400 },
      );
    if (!data.dataset.landlord.phone)
      return NextResponse.json(
        { message: "Add the owner's phone number before sharing." },
        { status: 400 },
      );
    const { statement } = previewLandlordStatement(data.dataset, data.request);
    const message = [
      `Hello ${data.dataset.landlord.name},`,
      `Your statement: ${statementDisplayDate(statement.from)} to ${statementDisplayDate(statement.to)}.`,
      ...statementSummaryRows(statement).map(
        (row) => `${row.label}: ${statementMoney(row.value)}`,
      ),
      ...(statement.status === "needs_review"
        ? ["Some figures need confirmation; review the full statement."]
        : []),
      data.dataset.organization.name,
    ].join("\n");
    return NextResponse.redirect(
      buildWaMeUrl({ phoneNumber: data.dataset.landlord.phone, message }),
    );
  } catch (error) {
    unstable_rethrow(error);
    return NextResponse.json(
      {
        message: isAppError(error)
          ? error.userMessage
          : "The statement summary could not be prepared.",
      },
      { status: isAppError(error) ? error.status : 400 },
    );
  }
}
