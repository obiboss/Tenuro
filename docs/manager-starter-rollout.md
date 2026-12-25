# Manager Starter and self-serve trial: local review and release gates

## Separate changes

The homepage refinement is a separate commit, `f9a8194496c61e1d097c7749e55a684253f068a1`, on live `29aa71a8aad716a799c1bd0adf7d4831c05a95cb`. The Starter/trial commit follows it on `codex/manager-starter-trial`; neither is pushed or deployed by this work.

## Existing journey and retained terms

The Manager registration route and form already existed. The two marketing trial buttons mistakenly targeted the demo contact route. They now use `/manager/register`; Book a Demo remains `/contact?workspace=manager`. Signed-in visitors go to their existing role workspace; a direct signup action while signed in cannot create another account. The existing signup action creates the auth user, Manager profile and company, then requests email verification or redirects an existing verified session. Its cleanup path is retained.

The existing `create_business_subscription_trial` database trigger starts a two-calendar-month trial at company creation. Trial duration and access remain unchanged, including new trials. The fallback application repair for an absent subscription remains unchanged. No trial is reset, retagged, capped, backfilled or rewritten by this migration. Source and synthetic tests demonstrate the intended trigger; its actual deployed configuration has not been checked.

## Prices, usage and authorization

- Starter: NGN 20,000 monthly (2,000,000 kobo), up to **50 unit records across the Manager company**, after explicit selection and verified payment. No Starter annual price.
- Premium retains NGN 70,000 monthly / NGN 600,000 yearly. No new middle tier or automatic repricing.
- Unmarked legacy subscriptions retain their uncapped existing terms and payment codes. Existing active/cancelled paid periods cannot be replaced by checkout. Existing automatic renewals retain their old path. New explicitly selected Premium checkouts use the atomic path when Starter setup is complete, still with the same prices and no unit cap; legacy checkout remains available if Starter setup is missing.
- Count every unit row for the organization: occupied, vacant, reserved, inactive, including units under inactive/archived properties. A tenant change or status change does not free quota. Do not delete business records to fit a plan. Larger companies can choose Premium.
- The cap affects new unit insertion or movement into a Starter company, never reading existing records. Existing imports use the same repository and are covered by the database trigger. Existing auth, subscription expiry and staff permissions remain in force. Only the company owner can initiate payment; staff see owner instructions.
- Preserve the current paid period. Plan changes are offered after expiry, with explicit owner selection. No automatic downgrade, mid-period replacement, proration, trial shortening or new immediate-upgrade charging policy is introduced. Immediate mid-period upgrades would need a separate approved policy.

## Server and database guarantees

New Starter checkout is off by default, independently of plan configuration. The server requires `BOPA_MANAGER_STARTER_CHECKOUT_ENABLED` to equal exactly `true`; absent, false or other values reject new Starter checkout before provider calls or payment-row creation and keep it unavailable in the subscription UI. This switch does not gate existing payment callbacks, webhooks, renewals, Premium or Developer checkout. Keep it absent or false for the coming-soon release; enabling paid Starter needs separate approval after verification.

The server resolves plan prices and provider codes; form values cannot supply an amount. The new code requires a distinct `PAYSTACK_MANAGER_STARTER_MONTHLY_PLAN_CODE`. It rejects code collisions with all existing Manager/Developer monthly/yearly codes, Starter yearly requests and Developer Starter requests. Before a tiered checkout starts it fetches the configured provider plan and checks code, amount, NGN and monthly/annually interval. Missing readiness/count/config or mismatches fail before initialization.

The prepared migration `supabase/migrations/20261225000000_manager_starter_plan.sql` adds no columns, changes no existing row and alters no RLS/auth policy. It installs:

1. A company-scoped advisory transaction lock and all-status unit-count trigger, including bulk writes and imports.
2. An enrollment check under the same lock, preventing a company above 50 units from acquiring Starter.
3. A checkout-slot claim RPC: repeated/concurrent initializations reuse or wait for a recent pending checkout rather than create another provider session.
4. An activation RPC that commits the paid receipt and entitlement together, validates source price/company/owner/transaction/reference and is idempotent.
5. An atomic recurring-renewal RPC that validates the established plan/customer, records the receipt and extends access together. Repeated references do not extend twice. A valid early renewal preserves remaining paid time; existing legacy renewals are unchanged.
6. A service-role-only readiness RPC that verifies both quota triggers and the billing RPCs exist. Starter is disabled in the UI and rejected by the server without it.

Tiered activation validates verified provider amount, currency, plan, reference, date and stored company/owner metadata. A `subscription.create` notification alone does not activate paid access. Recurring charges must match the current tier, provider plan and customer. Stale subscription-state notifications cannot cancel a different current subscription. The existing webhook signature verification is unchanged. A paid transaction that cannot be activated reports **contact support; do not pay again**, retaining an auditable pending record instead of inventing a refund, losing data or silently changing terms.

## Scoped support control

Manager signup and subscription now use an inline, 44px+ WhatsApp help link in document flow. Their floating help control is suppressed using the existing Reports convention, preventing overlap with password fields, payment controls and the mobile More navigation. Other pages retain the draggable floating control; SPA navigation back to Manager login is tested. No WhatsApp link is opened during automation.

## Local verification

Run from the worktree:

```
node tests/manager-starter-service.test.mjs
node tests/manager-trial-signup.test.mjs
node tests/manager-starter-sql.test.mjs
```

The SQL test uses an isolated in-memory PGlite installation under QA artifacts, installed with scripts disabled. To reproduce without changing app dependencies:

```
npm install --prefix artifacts/manager-starter-review/sql-runtime --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.4
```

The SQL test loads the existing subscription/payment table DDL and original trial function from this repository plus **minimal synthetic Manager tables**, then executes the actual prepared migration. It checks legacy row preservation, unchanged trials/Developer, 49/50/51 counts across all statuses, company isolation, moved/bulk/deleted units, checkout-slot reuse, atomic activation/renewal rollback, duplicate references, expiry-only Premium transition, role denial and readiness. The embedded engine serializes parallel calls; this is **not** a true multi-session concurrency proof or validation of the full deployed Manager schema/RLS.

The service and signup tests execute the actual source with strict mocked dependencies, never real accounts, email, database or provider requests. UI verification uses a local production build, fresh isolated browser contexts, fake local auth, loopback-only database/provider transport and blocked tracking. Build/test/screenshots are in `artifacts/manager-starter-review`; those artifacts, scripts and the SQL runtime are not application dependencies or release source.

## Required before any release

1. Review the exact commits/diff. The homepage-only commit is independently reviewable and requires no billing setup. Do not release the Starter/trial copy or handlers partially before setup/testing is approved.
2. Obtain an authorized **schema-only**, customer-free staging copy containing the real Manager foundation, existing RLS and trial triggers. The repository does not include the original Manager table creation DDL, so a complete fresh production-compatible schema cannot be reconstructed here. Do not extract credentials or customer records.
3. Apply the prepared migration to that isolated non-production database only, after separate approval for that environment. Verify the original company trial trigger produces two-month trials and verify every existing paid/trial row is unchanged. Check constraints, grants, search paths and the readiness return value `1`. Inspect target function/trigger names first and stop if unrelated existing objects occupy them.
4. Run true two-session tests from 49 units: hold the first insert transaction open, attempt a second insert in another session, then commit the first; only one must reach 50. Repeat with bulk import, enrollment racing an insert, two checkout claims and two copies of the same callback/renewal. Verify existing member/foreign-company/anonymous RLS against the full schema, including direct API insertion; no existing auth policy may be loosened.
5. With approval, create a **new** Paystack Starter plan in the test environment at NGN 2,000,000 kobo / monthly. Never edit/reuse the existing Premium or Developer provider plans. Configure only the new plan-code key through normal secret management, not a checked-in environment file. Verify sandbox plan GET, initialization, verified callbacks, signed webhook duplicates/out-of-order events and renewal failures. No real customers, charges, emails or checkout were used here.
6. Only after the separate exact-release and live-operation approvals: create the distinct live Starter plan, apply the reviewed migration/config through the approved release process, stage the exact application commit with Analytics still disabled, verify readiness and public/synthetic routes, then coordinate promotion. No such live operation is performed or implied by this local work.

## Rollback

Before **any** tiered enrollment/payment exists, the application can return to the previous reviewed release and the migration can be reversed in a reviewed transaction. First require:

```sql
select count(*) from public.business_subscriptions
where metadata @> '{"manager_plan_version":1}'::jsonb;
```

The count must be zero, and there must be no pending/paid version-1 checkout rows. Then drop only the new `manager_starter_unit_limit` and `manager_starter_enrollment` triggers and their new functions/RPCs (`enforce_manager_starter_unit_limit`, `enforce_manager_starter_enrollment`, `claim_manager_plan_checkout`, `activate_manager_plan_payment`, `record_manager_plan_renewal`, `manager_starter_plan_readiness`). Do not alter the original trial trigger or any existing records/plans. This is a review procedure, not an executed down migration.

After any Starter or version-1 Premium enrollment/payment, **do not deploy an older server that lacks the tiered payment handlers or drop the quota/renewal functions**. Preserve the current contract and reconcile pending provider outcomes. Roll back presentation independently or use a reviewed forward fix; any plan conversion, refund, cancellation or price change needs separate approval. Disabling new enrollment must retain callbacks/renewals for existing customers.

## Documentation consulted

- [Paystack Plan API](https://paystack.com/docs/api/plan/): plan fetch and amount/interval fields; plan updates can affect existing subscriptions, so a new isolated Starter plan is required.
- [PGlite getting started](https://pglite.dev/docs/): local in-memory PostgreSQL and execution of SQL migrations against synthetic fixtures.
