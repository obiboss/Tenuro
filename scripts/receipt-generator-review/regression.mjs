import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
const loadDependency = createRequire(import.meta.url);
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const ts = loadDependency(root + "/node_modules/typescript");
function loadSource(source, dependencies = {}) {
  const sandboxModule = { exports: {} };
  const code = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  vm.runInNewContext(code, {
    module: sandboxModule,
    exports: sandboxModule.exports,
    require(name) {
      if (name in dependencies) return dependencies[name];
      if (name === "server-only") return {};
      if (name === "zod") return loadDependency(root + "/node_modules/zod");
      if (name === "react/jsx-runtime")
        return loadDependency(root + "/node_modules/react/jsx-runtime");
      throw Error("Unmocked " + name);
    },
    console,
    Buffer,
    Date,
    URL,
    URLSearchParams,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    setTimeout,
  });
  return sandboxModule.exports;
}
const load = (name, deps) =>
  loadSource(fs.readFileSync(root + "/" + name, "utf8"), deps);
(async () => {
  const schema = load(
    "src/server/validators/public-receipt-generator.schema.ts",
  ).publicReceiptGeneratorSchema;
  const input = {
    landlordFullName: "Fictional Landlord",
    landlordPhoneNumber: "08000000000",
    landlordEmail: "",
    tenantFullName: "Fictional Tenant",
    tenantPhoneNumber: "08000000001",
    propertyAddress: "14 Example Crescent",
    propertyName: "",
    unitIdentifier: "Flat 2",
    cityState: "Lagos",
    totalRentDue: 600000,
    rentAmount: 400000,
    paymentDate: "2026-01-05",
    rentStartDate: "2026-01-01",
    rentDuration: "1_year",
    paymentMethod: "bank_transfer",
    paymentReference: "",
    receiptTier: "free",
    landlordSignature: "",
    stampImage: "",
    sourcePath: "/receipt-generator",
  };
  assert(schema.safeParse(input).success);
  assert.equal(
    schema.parse({
      ...input,
      totalRentDue: "600,000",
      rentAmount: "400,000.50",
    }).rentAmount,
    400000.5,
  );
  assert(
    schema.safeParse({
      ...input,
      landlordAddress: "Correspondence address",
      tenantAddress: "Rented property",
    }).success,
  );
  assert(!schema.safeParse({ ...input, rentAmount: 700000 }).success);
  assert(!schema.safeParse({ ...input, rentAmount: 0 }).success);
  let generationCalls = 0;
  let generationMode = "success";
  const action = load("src/actions/public-receipt-generator.actions.ts", {
    "@/server/services/public-receipt-generator.service": {
      generatePublicRentReceipt: async (parsed) => {
        generationCalls++;
        assert(["free", "paid"].includes(parsed.receiptTier));
        if (generationMode === "quota")
          throw {
            code: "PUBLIC_DOCUMENT_PAYMENT_REQUIRED",
            message: "Quota reached",
          };
        if (generationMode === "failure") throw new Error("PRIVATE");
        return { receiptId: "PRIVATE", receiptNumber: "SYNTHETIC" };
      },
    },
    "@/server/validators/public-receipt-generator.schema": {
      publicReceiptGeneratorSchema: schema,
    },
    "@/server/errors/app-error": {
      isAppError: (error) => Boolean(error && error.code),
    },
  });
  let outcome = await action.generatePublicReceiptAction(
    { ok: false, message: "" },
    new FormData(),
  );
  assert.equal(generationCalls, 0);
  assert.equal(outcome.ok, false);
  const data = new FormData();
  for (const [key, value] of Object.entries(input))
    data.set(key, String(value));
  outcome = await action.generatePublicReceiptAction(
    { ok: false, message: "" },
    data,
  );
  assert.equal(outcome.ok, true);
  data.set("receiptTier", "paid");
  outcome = await action.generatePublicReceiptAction(
    { ok: false, message: "" },
    data,
  );
  assert.equal(outcome.ok, true);
  generationMode = "quota";
  outcome = await action.generatePublicReceiptAction(
    { ok: false, message: "" },
    data,
  );
  assert.equal(outcome.ok, false);
  assert.equal(outcome.paymentRequired, true);
  assert.equal(outcome.receipt, undefined);
  const locations = load("src/lib/receipt-generator-locations.ts");
  const acquisition = load("src/lib/receipt-acquisition.ts", {
    "@/lib/receipt-generator-locations": locations,
  });
  assert.equal(
    acquisition.safeAcquisition(
      "https://www.google.com/search?q=PRIVATE&token=PRIVATE",
      "?token=PRIVATE",
    ).pageReferrer,
    "https://www.google.com/",
  );
  assert.equal(
    acquisition.safeAcquisition(
      "https://evil.example/private",
      "?utm_campaign=PRIVATE&utm_source=PRIVATE",
    ).campaignName,
    undefined,
  );
  assert.equal(
    acquisition.safeAnalyticsPath("/receipt-generator/lagos"),
    "/receipt-generator/lagos",
  );
  assert.equal(
    acquisition.safeAnalyticsPath("/receipt-generator/private-token"),
    null,
  );
  assert(
    !JSON.stringify(
      acquisition.safeAcquisition(
        "https://www.facebook.com/PRIVATE?token=PRIVATE",
        "?utm_source=facebook&utm_medium=social&utm_campaign=receipt_launch&utm_content=sample_preview&token=PRIVATE",
      ),
    ).includes("PRIVATE"),
  );
  const preview = load("src/lib/receipt-preview.ts");
  assert.equal(
    preview.receiptAmountWords(400000),
    "four hundred thousand naira only",
  );
  assert.equal(
    preview.receiptAmountWords(10.25),
    "ten naira and twenty-five kobo",
  );
  // Test the real receipt-only route's error presentation, without database calls.
  const ResponseMock = class {
    constructor(body, options = {}) {
      this.body = body;
      this.status = options.status ?? 200;
      this.headers = options.headers ?? {};
    }
    static json(body, options) {
      return new ResponseMock(JSON.stringify(body), options);
    }
  };
  let downloadMode = "expired",
    authorizedCalls = 0,
    renderCalls = 0;
  const downloadRoute = load(
    "src/app/receipt-generator/download/[receiptId]/route.ts",
    {
      "next/server": { NextResponse: ResponseMock },
      "@/server/errors/app-error": {
        isAppError: (error) => Boolean(error && error.code),
      },
      "@/server/services/public-receipt-generator.service": {
        getPublicGeneratedReceiptForDownload: async () => {
          authorizedCalls++;
          if (downloadMode === "expired")
            throw { code: "EXPIRED", status: 410, message: "PRIVATE" };
          if (downloadMode === "invalid")
            throw { code: "INVALID", status: 401, message: "PRIVATE" };
          return { receipt_number: "SYNTHETIC" };
        },
      },
      "@/server/services/receipt-pdf.service": {
        renderPublicGeneratedReceiptPdf: async () => {
          renderCalls++;
          if (downloadMode === "render") throw Error("PRIVATE");
          return Buffer.from("%PDF-synthetic");
        },
      },
    },
  );
  let response = await downloadRoute.GET(
    new Request("https://test.local/receipt-generator/download/PRIVATE"),
    { params: Promise.resolve({ receiptId: "PRIVATE" }) },
  );
  assert.equal(response.status, 400);
  assert.equal(authorizedCalls, 0);
  for (const [mode, status] of [
    ["expired", 410],
    ["invalid", 401],
    ["render", 500],
  ]) {
    downloadMode = mode;
    response = await downloadRoute.GET(
      new Request(
        "https://test.local/receipt-generator/download/PRIVATE?token=PRIVATE",
        { headers: { accept: "text/html" } },
      ),
      { params: Promise.resolve({ receiptId: "PRIVATE" }) },
    );
    assert.equal(response.status, status);
    assert(!response.body.includes("PRIVATE"));
    assert(response.body.includes("Return to receipt generator"));
    if (mode === "expired")
      fs.writeFileSync(
        root + "/artifacts/receipt-generator-review/expired-link-example.html",
        response.body,
      );
    assert.equal(response.headers["Referrer-Policy"], "no-referrer");
  }
  assert.equal(
    renderCalls,
    1,
    "Invalid/expired requests must not render a receipt",
  );
  downloadMode = "success";
  response = await downloadRoute.GET(
    new Request(
      "https://test.local/receipt-generator/download/PRIVATE?token=PRIVATE",
    ),
    { params: Promise.resolve({ receiptId: "PRIVATE" }) },
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers["Content-Type"], "application/pdf");
  // Exercise the real download helper in an isolated browser-like environment.
  const code = ts.transpileModule(
    fs.readFileSync(root + "/src/lib/public-document-download.ts", "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      },
    },
  ).outputText;
  let meta = 0,
    verified = 0,
    fallback = 0,
    handoff = 0;
  const sandboxModule = { exports: {} };
  const ctx = {
    module: sandboxModule,
    exports: sandboxModule.exports,
    require: () => ({ trackMetaDocumentDownload: () => meta++ }),
    URL: class extends URL {
      static createObjectURL() {
        return "blob:synthetic";
      }
      static revokeObjectURL() {}
    },
    TextDecoder,
    Blob,
    window: {
      location: {
        origin: "https://test.local",
        assign() {
          fallback++;
        },
      },
      setTimeout() {},
    },
    document: {
      createElement() {
        return {
          click() {
            handoff++;
          },
          remove() {},
        };
      },
      body: { appendChild() {} },
    },
    fetch: async () => ({
      ok: true,
      headers: {
        get: (name) => (name === "content-type" ? "application/pdf" : null),
      },
      arrayBuffer: async () =>
        new TextEncoder().encode("%PDF-1.7\nsynthetic").buffer,
    }),
  };
  vm.runInNewContext(code, ctx);
  const download = sandboxModule.exports.downloadPublicDocumentPdf;
  await download({
    url: "/private.pdf?token=secret",
    fallbackFilename: "safe.pdf",
    event: "ReceiptDownload",
    onVerifiedHandoff: () => verified++,
  });
  assert.equal(meta, 1);
  assert.equal(verified, 1);
  assert.equal(handoff, 1);
  ctx.fetch = async () => ({ ok: false, headers: { get: () => null } });
  await download({
    url: "/expired.pdf",
    fallbackFilename: "safe.pdf",
    event: "ReceiptDownload",
    onVerifiedHandoff: () => verified++,
  });
  assert.equal(verified, 1);
  assert.equal(meta, 1);
  assert.equal(fallback, 1);
  ctx.fetch = async () => ({
    ok: true,
    headers: { get: () => "application/pdf" },
    arrayBuffer: async () => new TextEncoder().encode("<html>not pdf").buffer,
  });
  await download({
    url: "/bad.pdf",
    fallbackFilename: "safe.pdf",
    event: "ReceiptDownload",
    onVerifiedHandoff: () => verified++,
  });
  assert.equal(verified, 1);
  assert.equal(fallback, 2);
  ctx.fetch = async () => ({
    ok: true,
    headers: {
      get: (name) => (name === "content-type" ? "application/pdf" : null),
    },
    arrayBuffer: async () => new TextEncoder().encode("%PDF-synthetic").buffer,
  });
  await download({
    url: "/agreement.pdf",
    fallbackFilename: "agreement.pdf",
    event: "TenancyAgreementDownload",
  });
  assert.equal(meta, 2);
  assert.equal(
    verified,
    1,
    "Agreement callback behavior must remain unchanged",
  );
  // Render only synthetic in-memory records; no database, credits or payment APIs.
  const renderer = await import(
    pathToFileURL(root + "/node_modules/@react-pdf/renderer/lib/react-pdf.js")
      .href
  );
  const current = load("src/server/services/receipt-pdf.service.tsx", {
    "@react-pdf/renderer": renderer,
    "@/lib/receipt-preview": preview,
  });
  const baseline = loadSource(
    loadDependency("node:child_process").execFileSync(
      "git",
      ["show", "HEAD:src/server/services/receipt-pdf.service.tsx"],
      { cwd: root, encoding: "utf8" },
    ),
    { "@react-pdf/renderer": renderer, "@/lib/receipt-preview": preview },
  );
  const receipt = {
    receipt_number: "SYNTHETIC-TEST",
    landlord_full_name: "Fictional Landlord",
    landlord_phone_number: "08000000000",
    tenant_full_name: "Fictional Tenant",
    tenant_phone_number: "08000000001",
    property_name: "",
    property_address: "14 Example Crescent",
    unit_identifier: "Flat 2",
    city_state: "Lagos",
    rent_amount: 400000,
    payment_date: "2026-01-05",
    created_at: "2026-01-05T10:00:00Z",
    rent_period_start: "2026-01-01",
    rent_period_end: "2026-12-31",
    rent_duration_months: 12,
    payment_method: "bank_transfer",
    payment_reference: null,
    metadata: { receipt_tier: "free" },
    receipt_snapshot: {
      payment: { total_rent_due: 600000, balance_outstanding: 200000 },
      signatures: { landlord: null, stamp: null },
    },
  };
  const out = root + "/artifacts/receipt-generator-review";
  for (const [name, record, service] of [
    ["old-baseline", receipt, baseline],
    ["old-current", receipt, current],
    [
      "old-extra-baseline",
      {
        ...receipt,
        receipt_snapshot: {
          ...receipt.receipt_snapshot,
          landlord: { address: "Legacy ignored address" },
        },
      },
      baseline,
    ],
    [
      "old-extra-current",
      {
        ...receipt,
        receipt_snapshot: {
          ...receipt.receipt_snapshot,
          landlord: { address: "Legacy ignored address" },
        },
      },
      current,
    ],
    [
      "old-pro-baseline",
      { ...receipt, metadata: { receipt_tier: "paid" } },
      baseline,
    ],
    [
      "old-pro-current",
      { ...receipt, metadata: { receipt_tier: "paid" } },
      current,
    ],
    [
      "new-part",
      {
        ...receipt,
        receipt_snapshot: {
          ...receipt.receipt_snapshot,
          layout_version: 2,
          landlord: { address: "8 Fictional Close" },
          tenant: { address: "14 Example Crescent" },
        },
      },
      current,
    ],
    [
      "new-pro",
      {
        ...receipt,
        metadata: { receipt_tier: "paid" },
        receipt_snapshot: {
          ...receipt.receipt_snapshot,
          layout_version: 2,
          landlord: { address: "8 Fictional Close" },
          tenant: { address: "14 Example Crescent" },
        },
      },
      current,
    ],
    [
      "new-long",
      {
        ...receipt,
        receipt_snapshot: {
          ...receipt.receipt_snapshot,
          layout_version: 2,
          landlord: {
            address: "Fictional correspondence address, "
              .repeat(6)
              .slice(0, 180),
          },
          tenant: {
            address: "Fictional rented property address, "
              .repeat(6)
              .slice(0, 180),
          },
        },
      },
      current,
    ],
    [
      "new-pro-full",
      {
        ...receipt,
        rent_amount: 600000,
        metadata: { receipt_tier: "paid" },
        receipt_snapshot: {
          layout_version: 2,
          payment: { total_rent_due: 600000, balance_outstanding: 0 },
        },
      },
      current,
    ],
    [
      "new-kobo",
      {
        ...receipt,
        rent_amount: 400000.5,
        receipt_snapshot: {
          layout_version: 2,
          payment: { total_rent_due: 600000, balance_outstanding: 199999.5 },
        },
      },
      current,
    ],
    [
      "new-signed",
      {
        ...receipt,
        receipt_snapshot: {
          ...receipt.receipt_snapshot,
          layout_version: 2,
          signatures: {
            landlord:
              "data:image/png;base64," +
              fs
                .readFileSync(out + "/synthetic-signature.png")
                .toString("base64"),
          },
        },
      },
      current,
    ],
    [
      "new-full",
      {
        ...receipt,
        rent_amount: 600000,
        receipt_snapshot: {
          layout_version: 2,
          payment: { total_rent_due: 600000, balance_outstanding: 0 },
        },
      },
      current,
    ],
  ]) {
    const bytes = await service.renderPublicGeneratedReceiptPdf(record);
    assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
    fs.writeFileSync(`${out}/${name}.pdf`, bytes);
  }
  console.log(
    "PASS: backward-compatible validation, overpayment refusal, safe attribution, amount words, verified PDF handoff, no fallback success, and synthetic old/new PDF rendering",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
