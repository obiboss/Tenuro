import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const ts = require(process.env.BOPA_TYPESCRIPT_MODULE || "typescript");
const jsx = (type, props, key) => ({ type, props: props || {}, key });
const Fragment = Symbol("fragment");
const jsxRuntime = { jsx, jsxs: jsx, Fragment };
const markers = (name) => name;
function load(file, dependencies = {}) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const result = ts.transpileModule(source, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  assert.equal(
    result.diagnostics.filter((d) => d.category === ts.DiagnosticCategory.Error)
      .length,
    0,
    file,
  );
  const sandboxModule = { exports: {} };
  vm.runInNewContext(result.outputText, {
    module: sandboxModule,
    exports: sandboxModule.exports,
    require(name) {
      if (name === "react/jsx-runtime") return jsxRuntime;
      if (name in dependencies) return dependencies[name];
      throw Error(`Unmocked dependency ${name} in ${file}`);
    },
  });
  return sandboxModule.exports;
}
const locations = load("src/lib/receipt-generator-locations.ts");
const shared = load(
  "src/components/public-tools/receipt-generator-landing.tsx",
  {
    "next/link": markers("Link"),
    "@/constants/bopa-contact": { BOPA_WHATSAPP_NUMBER: "00000000000" },
    "@/lib/whatsapp": { buildWaMeUrl: () => "https://example.invalid/help" },
    "lucide-react": Object.fromEntries(
      [
        "ArrowDown",
        "ArrowUpRight",
        "FileDown",
        "CalendarDays",
        "ShieldCheck",
      ].map((name) => [name, markers(name)]),
    ),
    "@/components/public-tools/receipt-generator-form": {
      ReceiptGeneratorForm: markers("ReceiptGeneratorForm"),
    },
    "@/components/public-tools/receipt-document-preview": {
      ReceiptDocumentPreview: markers("ReceiptDocumentPreview"),
    },
    "@/components/public-tools/receipt-static-downloads": {
      ReceiptStaticDownload: markers("ReceiptStaticDownload"),
    },
    "@/lib/receipt-generator-locations": locations,
  },
);
const city = load("src/app/receipt-generator/[location]/page.tsx", {
  "next/navigation": {
    notFound() {
      throw new Error("NOT_FOUND");
    },
  },
  "@/components/public-tools/receipt-generator-landing": shared,
  "@/lib/receipt-generator-locations": locations,
});
const national = load("src/app/receipt-generator/page.tsx", {
  "@/components/public-tools/receipt-generator-landing": shared,
});
const flatten = (tree) =>
  Array.isArray(tree)
    ? tree.flatMap(flatten)
    : !tree || typeof tree !== "object"
      ? []
      : [tree, ...flatten(tree.props?.children)];
const renderedText = (tree) =>
  Array.isArray(tree)
    ? tree.map(renderedText).join("")
    : tree == null || typeof tree === "boolean"
      ? ""
      : typeof tree !== "object"
        ? String(tree)
        : renderedText(tree.props?.children);
const content = (node) => renderedText(node).replace(/\s+/g, " ").trim();
function assertLanding(tree, location) {
  const nodes = flatten(tree);
  const form = nodes.filter((n) => n.type === "ReceiptGeneratorForm");
  assert.equal(form.length, 1);
  assert.equal(form[0].props.enhanced, true);
  assert.equal(
    form[0].props.sourcePath,
    location ? `/receipt-generator/${location.slug}` : "/receipt-generator",
  );
  assert.equal(form[0].props.sourceLocation, location?.label);
  assert.equal(nodes.filter((n) => n.type === "h1").length, 1);
  const heading = nodes.find((n) => n.type === "h1");
  assert.equal(
    content(heading),
    location?.title ?? "House Rent Receipt in Nigeria",
  );
  assert.equal(nodes.filter((n) => n.props?.id === "create-receipt").length, 1);
  assert.equal(nodes.filter((n) => n.props?.id === "sample-receipt").length, 1);
  assert.equal(
    nodes.filter((n) => n.type === "ReceiptDocumentPreview").length,
    2,
  );
  assert.deepEqual(
    nodes
      .filter((n) => n.type === "ReceiptStaticDownload")
      .map((n) => n.props.kind),
    ["sample", "template"],
  );
  const links = nodes.map((n) => n.props?.href).filter(Boolean);
  for (const href of [
    "#create-receipt",
    "#sample-receipt",
    "/blog/how-to-write-rent-receipt-in-nigeria",
    "/blog/rent-receipt-requirements-in-nigeria",
    "/blog/proof-of-rent-payment-in-nigeria",
  ])
    assert(links.includes(href), href);
  const text = content(tree);
  assert(text.includes("24 receipts for ₦2,500"));
  assert(text.includes("one month after payment"));
  assert(text.includes("sample is not proof of payment"));
  if (location) {
    assert(text.includes(location.description));
    assert(text.includes(location.intro));
    for (const item of location.useCases) assert(text.includes(item), item);
    assert(links.includes("/receipt-generator"));
  }
  assert.equal(
    links.some((href) => href.includes("Tenancy-Law-2011.pdf")),
    !location || location.slug === "lagos",
  );
}
assert.equal(city.generateStaticParams().length, 10);
for (const location of locations.receiptGeneratorLocations) {
  const result = await city.default({
    params: Promise.resolve({ location: location.slug }),
  });
  assert.equal(result.type, shared.ReceiptGeneratorLanding);
  const metadata = await city.generateMetadata({
    params: Promise.resolve({ location: location.slug }),
  });
  assert.equal(metadata.title, location.title);
  assert.equal(metadata.description, location.description);
  assert.equal(
    metadata.alternates.canonical,
    `https://boldverseproperty.com/receipt-generator/${location.slug}`,
  );
  assert.equal(metadata.openGraph.url, metadata.alternates.canonical);
  assertLanding(result.type(result.props), location);
  console.log(
    `PASS ${location.slug}: enhanced form, attribution, local content, downloads, canonical`,
  );
}
await assert.rejects(
  city.default({ params: Promise.resolve({ location: "unknown-city" }) }),
  /NOT_FOUND/,
);
const result = national.default();
assertLanding(result.type(result.props));
assert.equal(
  national.metadata.alternates.canonical,
  "https://boldverseproperty.com/receipt-generator",
);
for (const kind of ["sample", "template"]) {
  const pdf = fs.readFileSync(
    path.join(root, "public/downloads", `bopa-house-rent-receipt-${kind}.pdf`),
  );
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
}
console.log("PASS national page, invalid city, and both static PDF assets");
