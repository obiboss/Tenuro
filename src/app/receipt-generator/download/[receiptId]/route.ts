import { NextResponse } from "next/server";
import { isAppError } from "@/server/errors/app-error";
import { renderPublicGeneratedReceiptPdf } from "@/server/services/receipt-pdf.service";
import { getPublicGeneratedReceiptForDownload } from "@/server/services/public-receipt-generator.service";

type PublicReceiptDownloadRouteProps = {
  params: Promise<{
    receiptId: string;
  }>;
};

export async function GET(
  request: Request,
  { params }: PublicReceiptDownloadRouteProps,
) {
  const { receiptId } = await params;
  const url = new URL(request.url);
  const token = url.searchParams.get("token");

  if (!token) return downloadError(request, 400);

  try {
    const receipt = await getPublicGeneratedReceiptForDownload({
      receiptId,
      token,
    });
    const pdfBuffer = await renderPublicGeneratedReceiptPdf(receipt);
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${receipt.receipt_number}.pdf"`,
        "Cache-Control": "private, no-store, max-age=0",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch (error) {
    const status =
      isAppError(error) && [400, 401, 403, 404, 410].includes(error.status)
        ? error.status
        : 500;
    return downloadError(request, status);
  }
}

function downloadError(request: Request, status: number) {
  const title =
    status === 410
      ? "This receipt link has expired"
      : status === 500
        ? "Your PDF could not be prepared"
        : "This receipt link is unavailable";
  const message =
    status === 410
      ? "This link can no longer retrieve the receipt. Ask the sender for a current copy, or contact BOPA for help."
      : status === 500
        ? "Please try this link again. If the problem continues, contact BOPA for help."
        : "Check that you opened the complete link supplied by the sender. You do not need to create an account to download an eligible receipt.";
  const headers = {
    "Cache-Control": "private, no-store, max-age=0",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  };
  if (request.headers.get("accept")?.includes("application/json"))
    return NextResponse.json({ message }, { status, headers });
  // Fixed copy only: never echo the identifier, token, supplied URL or internal error.
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>${title} | BOPA</title><style>body{margin:0;background:#f8f7f4;color:#16243b;font:16px/1.7 system-ui,sans-serif}main{max-width:540px;margin:12vh auto;padding:28px}strong{color:#1b4fd8}h1{font-size:30px;line-height:1.2;letter-spacing:-1px}p{color:#596575}a,button{display:inline-block;min-height:44px;box-sizing:border-box;padding:10px 16px;margin:8px 8px 0 0;border:1px solid #dce2ea;border-radius:10px;background:white;color:#1b4fd8;font:inherit;text-decoration:none;cursor:pointer}a:focus-visible,button:focus-visible{outline:3px solid #1b4fd8;outline-offset:3px}</style></head><body><main><strong>BOPA</strong><h1>${title}</h1><p>${message}</p>${status === 500 ? '<button type="button" onclick="window.location.reload()">Try download again</button>' : ""}<a href="/receipt-generator">Return to receipt generator</a><a href="/contact">Contact BOPA</a></main></body></html>`;
  return new NextResponse(html, {
    status,
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}
