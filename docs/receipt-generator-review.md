# Receipt generator implementation review

Status: receipt UI, SEO, compatible address snapshots, PDF additions and static assets are implemented locally. **Production GA4 is not repaired or verified.** No commit, push, deployment, production record creation or migration was performed. No migration is needed: optional addresses and a version marker use the existing receipt snapshot JSON.

## Review the result

Open `artifacts/receipt-generator-review/hero-1440.png` and `hero-390.png`; full pages and workspace screenshots also exist at 375, 390, 768 and 1440 pixels. Before screenshots are production read-only captures at 390 and 1440 pixels. The mobile hero omits the duplicate large sample; the live draft and sample section remain. Receipt-only CSS replaces the overlapping floating WhatsApp control with an accessible header Help link. The shared help component is unchanged.

The page has the requested title, H1, subtitle, canonical, Open Graph/Twitter image and server-rendered guidance. The existing guides and city routes are linked, not rewritten. Fields retain values through validation and network failures. The existing free/Pro options, payment component and account prompt remain. The success summary exposes the actual outstanding balance. New unsigned PDFs explicitly say Not signed; new Pro part payments do not display the fallback PAID stamp.

## Assets

- `public/downloads/bopa-house-rent-receipt-sample.pdf`: one-page A4, fictional part-payment example, marked SAMPLE.
- `public/downloads/bopa-house-rent-receipt-template.pdf`: one-page A4 blank form, independent party addresses and explicitly labelled rows/signature/date.
- `public/images/receipt-generator-og.png`: original 1200×630 social artwork using fictional details.
- Static examples have no generation API, database, entitlement or sign-up dependency. Both links were verified as PDF downloads in a browser. PDF text and two independent renderers were checked.

## Analytics findings and blocker — read before deployment

The existing root integration conditionally loads GA from NEXT_PUBLIC_GA_MEASUREMENT_ID. The local key is absent and there is no linked .vercel project configuration. The supplied live-page finding reports no detectable tag. These facts do not establish whether production has a missing build variable, a stale deployment or another configuration problem: deployment/property access is unavailable. No measurement ID has been invented or saved to project configuration. A clearly synthetic ID was used only in the isolated local test process and mocked transport.

An attempted expansion to shared site-wide tracking was rejected by automatic approval review as outside receipt scope. `src/app/layout.tsx` was restored to its original content. **ReceiptAnalyticsBridge is deliberately unmounted.** The original unrelated analytics behavior is preserved. Receipt instrumentation currently dispatches bounded local DOM events; it does not establish live GA delivery. Mounting a second tracker beside the original is unsafe and risks duplicate tracking and automatic link/form/token disclosure. Do not enable this by simply adding a GA ID and mounting the bridge.

To finish measurement: confirm the intended production GA4 ID/property and provide a separate test stream or isolated staging environment; approve/review the minimum safe route/layout or analytics-boundary work needed to exclude receipts from any previously loaded global tracker during client navigation. Then verify real script/network delivery and DebugView/realtime in the correct test property, including navigation into and out of receipts. No production receipt should be generated for this test.

Prepared receipt-only code uses an opaque sandboxed HTML frame with no parent DOM access, an allowlist of receipt/city paths, origin-only Google/Facebook referrers, and fixed campaign values. Unknown/malicious referrers and campaign values are discarded. Consent is required before the prepared bridge loads GA or stores an anonymous client. It honors DNT/GPC; opted-in clients have a bounded 90-day anonymous identifier and a 30-minute idle session. Actual events refresh last activity; a new session resets acquisition. This remains an isolated implementation proposal, not a verified production Google SDK integration.

Funnel names: receipt_page_view, receipt_generate_attempt, receipt_created, receipt_pdf_ready, receipt_template_click, receipt_sample_click, receipt_generation_blocked. Failure reasons are validation/quota/generation only. IDs are used only in local component refs/keys and never as event parameters. receipt_created requires successful server completion. receipt_pdf_ready occurs only after successful HTTP/content-type/PDF-signature verification and Blob handoff initiation, once per receipt result; fallback navigation emits neither this event nor the existing Meta download signal. Handoff does not prove a file was saved. The shared download helper's new callback is optional; agreement behavior is unchanged.

The existing server receipt_downloaded usage row is written before rendering and is also invoked by WhatsApp. Workflow-key upserts may overwrite prior rows. Historical rows and reporting have not been changed; these rows must not be treated as a complete funnel or proof of saved PDFs.

Safe future Facebook example:
`https://boldverseproperty.com/receipt-generator?utm_source=facebook&utm_medium=social&utm_campaign=receipt_launch&utm_content=sample_preview`
No claim is made about the exact posts responsible for the historical five Facebook views.

## Verification and limits

- Browser: 375/390/768/1440 widths, screenshot inspection, no horizontal overflow, no page errors, associated labels, retained fields after validation, automatic January-31 end-date calculation, explicit tenant-address confirmation, one attempt on double click, real static downloads, canonical/title/single H1/social image metadata and MIME. No receipt completion on invalid input or sample/template clicks. See browser-verification.json.
- Synthetic action mocks: invalid input does not call generation; eligible free/Pro responses and quota refusal are handled. No payment/database service was called.
- Real PDF renderer: old free and Pro snapshot outputs compared with HEAD; new full, partial, Pro and 180-character addresses rendered locally. Old text is unchanged. All 13 examples fit one A4 page. Historical free, Pro and extra-address-key snapshots have identical extracted text AND rendered pixels. New examples retain complete 180-character addresses, support kobo in amounts and words, distinguish partial/full payment and preserve at least 6 points between signature labels and footer text. Only explicit layout_version: 2 snapshots use the new renderer layout. See pdf-verification.json and synthetic PDF examples.
- Download helper: verified PDF emits handoff + existing Meta signal; HTTP failure, wrong PDF bytes and fallback do not emit success.
- Isolated analytics mocks: Google/Facebook/direct, safe city landing paths, malicious query/referrer/payload redaction, stable anonymous client, event-updated session activity and 30-minute expiry with attribution reset. See analytics-mock-verification.json. **No real GA4 property, production attribution, browser Google SDK behavior or returning-user report has been verified.**
- No live entitlement, Paystack, WhatsApp send or account-claim mutation was exercised. Their protected code/routes are unchanged. These require an isolated Supabase/Paystack sandbox for full end-to-end validation. Existing share/download/claim links are retained.
- Browser navigation timings are local development measurements, not a production benchmark or Core Web Vitals improvement claim. The final local desktop development capture recorded DOMContentLoaded 1.079 s, load 1.992 s, FCP 1.264 s, LCP 1.756 s and CLS 0; compilation, tooling and machine load affect these single-run values. Field CWV and a production/staging Lighthouse run remain unverified.

- Receipt-scoped lint: exit 0, with two existing React-PDF Image alt warnings. Project lint remains blocked by existing setState-in-effect errors in manager-offline-data-provider.tsx:120 and offline-conflict-dialog.tsx:82.
- A prior default Turbopack production build passed (production-build.txt). The final Webpack build compiled successfully but failed type checking on the unchanged developer dashboard searchParams type. After regenerating Next types, standalone typecheck reports that dashboard error and two unchanged manager-overview test fixture errors (missing required frequency fields). No receipt-source type errors were reported. The final full build/typecheck is therefore NOT green.
- The three existing guide routes and their receipt CTA source were inspected and linked. Live guide HTTP health could not be verified: external fetches failed and cold local compilation timed out. Guide content and city routes were not modified.
- Missing/expired/invalid/render-failure download responses have readable token-free guidance and safe links, retain status codes and access checks, and use no-store/no-referrer/noindex. Mock route tests cover 400/401/410/500 and successful PDF responses; unauthorized requests never render.
- Saved reproducible synthetic regression and analytics mock scripts both exited 0 in the final run. Their text logs and JSON evidence are in artifacts/receipt-generator-review. These are mocks, not evidence of production GA delivery or live payment eligibility.

## Re-run checks

`node scripts/receipt-generator-review/regression.mjs`

`node scripts/receipt-generator-review/analytics-mocks.mjs`

Browser check: run the app locally on port 3107, install Playwright in an isolated tools directory, set BOPA_PLAYWRIGHT_MODULE to that directory's playwright module, then run `node scripts/receipt-generator-review/browser.mjs`. The script uses local synthetic invalid input only. It must never be repointed at production to submit a receipt. It blocks third-party analytics transports.

Static assets: `python scripts/receipt-generator-review/generate-assets.py` requires reportlab, Pillow, PyMuPDF, and the referenced Windows Segoe fonts. Tool dependencies were installed outside the app; package.json and package-lock.json were not changed.

## Legal/content source

The page links to the official Lagos Ministry of Justice Tenancy Law 2011, section 5: https://lagosstatemoj.org/wp-content/uploads/2020/12/Tenancy-Law-2011.pdf . It acknowledges limited applicability and makes no nationwide compliance guarantee. No duplicate article, fabricated rating/review or unsupported schema was added.

## Exact files

See receipt-generator-changed-files.txt for the complete tracked/untracked file manifest, including review artifacts. Changes are confined to receipt surfaces, an optional shared PDF-download callback, compatible receipt snapshot/PDF handling, and unmounted receipt analytics preparation. Root layout, agreement routes, payment callbacks, entitlement services, authentication and Supabase policies are unchanged.
