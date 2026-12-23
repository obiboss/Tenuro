import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const loadDependency = createRequire(import.meta.url);
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const ts = loadDependency(root + "/node_modules/typescript");
function load(name, deps = {}, globals = {}) {
  const sandboxModule = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(root + "/" + name, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      module: sandboxModule,
      exports: sandboxModule.exports,
      require: (key) => {
        if (key in deps) return deps[key];
        throw Error(key);
      },
      Date,
      URL,
      URLSearchParams,
      console,
      ...globals,
    },
  );
  return sandboxModule.exports;
}
const locations = load("src/lib/receipt-generator-locations.ts");
const acquisition = load("src/lib/receipt-acquisition.ts", {
  "@/lib/receipt-generator-locations": locations,
});
const sessions = load("src/lib/receipt-analytics-session.ts", {
  "@/lib/receipt-acquisition": acquisition,
});
const memory = () => {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
  };
};
const local = memory(),
  session = memory();
const id = () => "01234567-89ab-cdef-0123-456789abcdef";
const now = Date.UTC(2026, 0, 1);
let s = sessions.receiptAnalyticsSession(
  local,
  session,
  now,
  "https://www.google.com/search?q=PRIVATE",
  "?token=PRIVATE",
  id,
);
assert.equal(s.acquisition.pageReferrer, "https://www.google.com/");
const first = s.sessionId;
s = sessions.receiptAnalyticsSession(
  local,
  session,
  now + 20 * 60000,
  "",
  "",
  id,
);
assert.equal(s.sessionId, first);
s = sessions.receiptAnalyticsSession(
  local,
  session,
  now + 40 * 60000,
  "",
  "",
  id,
);
assert.equal(s.sessionId, first, "Actual events must refresh activity");
s = sessions.receiptAnalyticsSession(
  local,
  session,
  now + 71 * 60000,
  "https://www.facebook.com/PRIVATE",
  "?utm_source=facebook&utm_medium=social&utm_campaign=receipt_launch&utm_content=sample_preview&token=PRIVATE",
  id,
);
assert.notEqual(s.sessionId, first);
assert.equal(s.acquisition.campaignSource, "facebook");
assert.equal(s.clientId, id());
s = sessions.receiptAnalyticsSession(
  local,
  session,
  now + 102 * 60000,
  "",
  "",
  id,
);
assert.equal(s.acquisition.pageReferrer, "");
assert.equal(
  s.acquisition.campaignSource,
  undefined,
  "Direct session must not inherit old campaign",
);
const trafficCases = [
  ["google", "https://www.google.com/search?q=PRIVATE", "?tenant=PRIVATE"],
  [
    "facebook",
    "https://m.facebook.com/PRIVATE?token=PRIVATE",
    "?utm_source=facebook&utm_medium=social&utm_campaign=receipt_launch&utm_content=sample_preview&phone=PRIVATE",
  ],
  ["direct", "", "?token=PRIVATE&utm_source=PRIVATE&utm_campaign=PRIVATE"],
];
const NextResponse = class {
  constructor(body, options = {}) {
    this.body = body;
    this.options = options;
  }
};
const route = load(
  "src/app/receipt-analytics-frame.html/route.ts",
  {
    "next/server": { NextResponse },
    "@/lib/receipt-generator-locations": locations,
  },
  { process: { env: { NEXT_PUBLIC_GA_MEASUREMENT_ID: "G-TEST000001" } } },
);
const response = route.GET();
const inline = response.body.match(/<script>([\s\S]*?)<\/script>/)[1];
const report = [];
for (const [channel, referrer, search] of trafficCases) {
  const parent = { postMessage() {} };
  let listener;
  const context = {
    parent,
    dataLayer: [],
    document: { URL: "http://test.local/receipt-analytics-frame.html" },
    URL,
    console,
    addEventListener: (type, fn) => (listener = fn),
  };
  context.window = context;
  vm.runInNewContext(inline, context);
  const a = acquisition.safeAcquisition(referrer, search);
  const base = {
    path: "/receipt-generator/lagos",
    clientId: id(),
    sessionId: "1767225600",
    acquisition: a,
  };
  for (const name of [
    "page_view",
    "receipt_page_view",
    "receipt_generate_attempt",
    "receipt_created",
    "receipt_pdf_ready",
    "receipt_template_click",
    "receipt_sample_click",
    "receipt_generation_blocked",
  ])
    listener({
      source: parent,
      origin: "http://test.local",
      data: {
        ...base,
        name,
        reason: "quota",
        email: "PRIVATE",
        amount: "PRIVATE",
      },
    });
  const before = context.dataLayer.length;
  listener({
    source: parent,
    origin: "http://test.local",
    data: {
      ...base,
      name: "page_view",
      path: "/api/receipts/PRIVATE?token=PRIVATE",
    },
  });
  assert.equal(context.dataLayer.length, before);
  const events = context.dataLayer
    .map((args) => Array.from(args))
    .filter((args) => args[0] === "event");
  assert.equal(events.length, 8);
  assert(
    events.every(
      (args) =>
        args[2].page_location ===
        "https://boldverseproperty.com/receipt-generator/lagos",
    ),
  );
  assert(!JSON.stringify(events).includes("PRIVATE"));
  if (channel === "google")
    assert.equal(events[0][2].page_referrer, "https://www.google.com/");
  if (channel === "facebook") {
    assert.equal(events[0][2].campaign_source, "facebook");
    assert.equal(events[0][2].campaign_medium, "social");
  }
  if (channel === "direct") {
    assert.equal(events[0][2].page_referrer, "");
    assert.equal(events[0][2].campaign_source, undefined);
  }
  report.push({
    channel,
    events: events.map((args) => ({ name: args[1], params: args[2] })),
  });
}
const funnelEvents = [];
const funnel = load(
  "src/lib/receipt-funnel.ts",
  {},
  {
    window: {
      location: { pathname: "/receipt-generator" },
      dispatchEvent: (event) => funnelEvents.push(event.detail),
    },
    CustomEvent: class {
      constructor(type, options) {
        this.detail = options.detail;
      }
    },
  },
);
funnel.trackReceiptGenerationOutcome({
  ok: false,
  fieldErrors: { field: ["PRIVATE"] },
});
funnel.trackReceiptGenerationOutcome({ ok: false, paymentRequired: true });
funnel.trackReceiptGenerationOutcome({ ok: false });
assert(!funnelEvents.some((event) => event.name === "receipt_created"));
funnel.trackReceiptGenerationOutcome({
  ok: true,
  receipt: { id: "PRIVATE", name: "PRIVATE", amount: "PRIVATE" },
});
assert.equal(
  funnelEvents.filter((event) => event.name === "receipt_created").length,
  1,
);
assert(!JSON.stringify(funnelEvents).includes("PRIVATE"));
fs.writeFileSync(
  root + "/artifacts/receipt-generator-review/analytics-mock-verification.json",
  JSON.stringify(
    {
      status: "PASS - isolated mocks only, not live GA4 property verification",
      sessionTimeoutMinutes: 30,
      stableAnonymousClient: true,
      cases: report,
      funnelEvents,
    },
    null,
    2,
  ),
);
console.log(
  "PASS: Google/Facebook/direct acquisition, stable consent-based client, idle expiry, event activity refresh, city paths and malicious query/referrer/payload redaction",
);
