import { NextResponse } from "next/server";
import { getAppBaseUrl } from "@/server/constants/routes";
import { confirmLandlordDocumentPackage } from "@/server/services/landlord-document-credits.service";

export async function GET(request: Request) {
  const reference = new URL(request.url).searchParams.get("reference")?.trim() ?? "";
  const appUrl = getAppBaseUrl();
  if (!/^BOPA-LDC-[A-F0-9]{32}$/.test(reference)) {
    return NextResponse.redirect(new URL("/payments?documentCredits=failed", appUrl));
  }
  try {
    await confirmLandlordDocumentPackage(reference);
    return NextResponse.redirect(
      new URL("/payments?documentCredits=success#document-credits", appUrl),
    );
  } catch (error) {
    console.error("Landlord document package verification failed:", {
      reference,
      error:
        error instanceof Error
          ? { name: error.name, message: error.message }
          : String(error),
    });
    return NextResponse.redirect(
      new URL("/payments?documentCredits=failed#document-credits", appUrl),
    );
  }
}
