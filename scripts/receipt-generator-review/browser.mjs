import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const loadDependency = createRequire(import.meta.url);
const { chromium } = loadDependency(
  process.env.BOPA_PLAYWRIGHT_MODULE || "playwright",
);
import fs from "node:fs";
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/receipt-generator-review",
);
fs.mkdirSync(root, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    executablePath:
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const telemetry = [];
  context.setDefaultTimeout(90000);
  console.log("Starting local receipt browser checks");
  await context.route(/google-analytics\.com\/g\/collect/, async (route) => {
    telemetry.push(new URL(route.request().url()).searchParams.get("data"));
    await route.fulfill({
      status: 204,
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await context.route(/googletagmanager\.com\/gtag\/js/, async (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `(()=>{let config={};function run(args){const a=Array.from(args);if(a[0]==='config')config=a[2];if(a[0]==='event')fetch('https://www.google-analytics.com/g/collect?data='+encodeURIComponent(JSON.stringify({name:a[1],params:a[2],clientId:config.client_id})));}const q=window.dataLayer||[];q.forEach(run);q.push=function(...items){items.forEach(run);return Array.prototype.push.apply(this,items);};})();`,
    }),
  );
  await context.route(/facebook\.net|facebook\.com\/tr/, (route) =>
    route.abort(),
  );
  const page = await context.newPage();
  const failures = [];
  page.on("pageerror", (e) => failures.push(e.message));
  await context.addInitScript(() => {
    window.__receiptPerf = { lcp: 0, cls: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          window.__receiptPerf.lcp = entry.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          if (!entry.hadRecentInput) window.__receiptPerf.cls += entry.value;
      }).observe({ type: "layout-shift", buffered: true });
    } catch {}
    window.__receiptEvents = [];
    window.addEventListener("bopa:receipt-funnel", (event) =>
      window.__receiptEvents.push(event.detail),
    );
  });
  await page.goto(
    "http://localhost:3107/receipt-generator?utm_source=facebook&utm_medium=social&utm_campaign=receipt_launch&utm_content=sample_preview&token=SYNTHETIC_PRIVATE_SENTINEL",
    {
      waitUntil: "domcontentloaded",
      timeout: 120000,
      referer: "https://www.google.com/search?q=SYNTHETIC_PRIVATE_SENTINEL",
    },
  );
  await page
    .getByRole("heading", { level: 1, name: "House Rent Receipt in Nigeria" })
    .waitFor({ timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  const initialPerformance = await page.evaluate(() => ({
    navigation: performance
      .getEntriesByType("navigation")
      .map((n) => ({
        domContentLoaded: n.domContentLoadedEventEnd,
        load: n.loadEventEnd,
      })),
    paint: performance
      .getEntriesByType("paint")
      .map((p) => ({ name: p.name, time: p.startTime })),
    ...window.__receiptPerf,
  }));
  console.log("Local page ready");
  const widths = [];
  for (const width of [375, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    );
    if (overflow) throw Error("Horizontal overflow at " + width);
    await page.screenshot({
      path: `${root}/after-${width}.png`,
      fullPage: true,
    });
    await page.screenshot({ path: `${root}/hero-${width}.png` });
    await page.locator("#create-receipt").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${root}/workspace-${width}.png` });
    widths.push(width);
    console.log("Captured width", width);
  }
  const html = await page.content();
  if (
    !html.includes(
      "House Rent Receipt in Nigeria: Free PDF Generator | BOPA",
    ) ||
    !html.includes("receipt-generator-og.png")
  )
    throw Error("Missing SEO metadata");
  if ((await page.locator("h1").count()) !== 1) throw Error("Expected one H1");
  if (
    (await page.locator("link[rel=canonical]").getAttribute("href")) !==
    "https://boldverseproperty.com/receipt-generator"
  )
    throw Error("Canonical changed");
  if (
    (await page
      .locator('meta[property="og:image"]')
      .first()
      .getAttribute("content")) !==
    "https://boldverseproperty.com/images/receipt-generator-og.png"
  )
    throw Error("Wrong OG image URL");
  if (
    (await page
      .locator('meta[property="og:image:width"]')
      .first()
      .getAttribute("content")) !== "1200" ||
    (await page
      .locator('meta[property="og:image:height"]')
      .first()
      .getAttribute("content")) !== "630"
  )
    throw Error("Wrong OG dimensions");
  if (
    (await page
      .locator('meta[name="twitter:card"]')
      .first()
      .getAttribute("content")) !== "summary_large_image"
  )
    throw Error("Wrong Twitter card");
  const sitemap = await (
    await page.request.get("http://localhost:3107/sitemap.xml")
  ).text();
  if (!sitemap.includes("https://boldverseproperty.com/receipt-generator"))
    throw Error("Missing sitemap URL");
  for (const slug of [
    "how-to-write-rent-receipt-in-nigeria",
    "rent-receipt-requirements-in-nigeria",
    "proof-of-rent-payment-in-nigeria",
  ]) {
    if ((await page.locator('a[href="/blog/' + slug + '"]').count()) !== 1)
      throw Error("Missing guide link " + slug);
  }
  await page.locator("[name=totalRentDue]").fill("600000");
  await page.locator("[name=rentAmount]").fill("450000");
  await page.waitForFunction(() =>
    document
      .querySelector("#create-receipt aside")
      ?.textContent.includes("DRAFT"),
  );
  if (
    (await page.locator("#create-receipt aside").innerText()).includes(
      "Amara Cole",
    )
  )
    throw Error("Sample mixed with user draft");
  await page
    .locator("[name=landlordFullName]")
    .fill("SYNTHETIC_PRIVATE_SENTINEL");
  await page
    .locator("[name=propertyAddress]")
    .fill("SYNTHETIC_PRIVATE_ADDRESS");
  await page.locator("[name=cityState]").fill("Lagos");
  await page.locator("[name=totalRentDue]").fill("600000");
  await page.locator("[name=rentAmount]").fill("400000");
  await page.locator("[name=rentStartDate]").fill("2026-01-31");
  await page.waitForFunction(
    () => document.querySelector("#receipt-rentEnd")?.value === "2027-01-30",
  );
  const end = await page.getByLabel("Rent ends on").inputValue();
  if (end !== "2027-01-30") throw Error("Wrong automatic end date " + end);
  await page.getByRole("checkbox", { name: /tenant’s address/ }).check();
  if (
    !(await page.locator("[name=tenantAddress]").inputValue()).includes(
      "SYNTHETIC_PRIVATE_ADDRESS",
    )
  )
    throw Error("Confirmed address not copied");
  await page
    .getByRole("button", { name: "Generate my receipt", exact: true })
    .click({ clickCount: 2 });
  await page
    .getByText("Please correct the highlighted fields.", { exact: true })
    .waitFor();
  if (
    (await page.locator("[name=propertyAddress]").inputValue()) !==
    "SYNTHETIC_PRIVATE_ADDRESS"
  )
    throw Error("Lost form values on validation");
  await page.waitForTimeout(1000);
  const downloads = [];
  for (const kind of ["sample", "template"]) {
    const url = `http://localhost:3107/downloads/bopa-house-rent-receipt-${kind}.pdf`;
    const response = await page.request.get(url);
    const bytes = await response.body();
    if (
      response.status() !== 200 ||
      !response.headers()["content-type"].includes("application/pdf") ||
      bytes.subarray(0, 5).toString() !== "%PDF-"
    )
      throw Error("Bad static PDF");
    const link = page.locator(
      `a[href='/downloads/bopa-house-rent-receipt-${kind}.pdf']`,
    );
    const download = page.waitForEvent("download");
    await link.click();
    downloads.push((await download).suggestedFilename());
  }
  await page.waitForTimeout(1500);
  const events = await page.evaluate(() => window.__receiptEvents);
  if (JSON.stringify(events).includes("SYNTHETIC_PRIVATE"))
    throw Error("Sensitive form data leaked into funnel");
  for (const name of [
    "receipt_generate_attempt",
    "receipt_generation_blocked",
    "receipt_sample_click",
    "receipt_template_click",
  ])
    if (!events.some((event) => event.name === name))
      throw Error("Missing funnel event " + name);
  if (
    events.filter((event) => event.name === "receipt_generate_attempt")
      .length !== 1
  )
    throw Error("Double-click inflated attempt");
  if (
    events.some(
      (event) =>
        event.name === "receipt_created" || event.name === "receipt_pdf_ready",
    )
  )
    throw Error("False completion on validation or static download");
  const og = await page.request.get(
    "http://localhost:3107/images/receipt-generator-og.png",
  );
  if (
    og.status() !== 200 ||
    !og.headers()["content-type"].includes("image/png")
  )
    throw Error("OG asset unavailable");
  const report = {
    widths,
    downloads,
    events,
    pageErrors: failures,
    analytics:
      "Receipt DOM funnel events only; shared analytics restored, live GA integration blocked pending review/configuration",
    metrics: initialPerformance,
  };
  fs.writeFileSync(
    `${root}/browser-verification.json`,
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
