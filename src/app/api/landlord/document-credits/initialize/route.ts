import { NextResponse } from "next/server";
import { isAppError } from "@/server/errors/app-error";
import { getSessionUser } from "@/server/services/auth.service";
import {
  getLandlordDocumentCreditSummary,
  initializeLandlordDocumentPackage,
  type LandlordDocumentProduct,
} from "@/server/services/landlord-document-credits.service";

const isProduct = (value: unknown): value is LandlordDocumentProduct =>
  value === "receipt" || value === "tenancy_agreement";

export async function GET(request: Request) {
  try {
    const landlord = await getSessionUser();
    if (!landlord) {
      return NextResponse.json({ message: "Authentication required." }, { status: 401 });
    }
    if (landlord.role !== "landlord") {
      return NextResponse.json({ message: "Landlord access required." }, { status: 403 });
    }
    const product = new URL(request.url).searchParams.get("product");
    if (!isProduct(product)) {
      return NextResponse.json({ message: "Invalid document product." }, { status: 400 });
    }
    const summary = await getLandlordDocumentCreditSummary(landlord.id, product);
    return NextResponse.json(summary, {
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Landlord document credit lookup failed:", error);
    return NextResponse.json(
      { message: isAppError(error) ? error.userMessage : "Credit balance could not be checked." },
      { status: isAppError(error) ? error.status : 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
      return NextResponse.json({ message: "Request origin could not be verified." }, { status: 403 });
    }
    const body = (await request.json().catch(() => null)) as
      | Record<string, unknown>
      | null;
    if (!isProduct(body?.product)) {
      return NextResponse.json({ message: "Invalid document product." }, { status: 400 });
    }
    if (typeof body?.email !== "string") {
      return NextResponse.json({ message: "Enter an email address for your payment receipt." }, { status: 400 });
    }
    const landlord = await getSessionUser();
    if (!landlord) {
      return NextResponse.json({ message: "Authentication required." }, { status: 401 });
    }
    if (landlord.role !== "landlord") {
      return NextResponse.json({ message: "Landlord access required." }, { status: 403 });
    }
    const initialized = await initializeLandlordDocumentPackage({
      landlord,
      product: body.product,
      email: body.email,
    });
    return NextResponse.json(initialized, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Landlord document package initialization failed:", error);
    return NextResponse.json(
      { message: isAppError(error) ? error.userMessage : "Payment could not be started." },
      { status: isAppError(error) ? error.status : 500 },
    );
  }
}
