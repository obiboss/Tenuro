# Admin activity and free-tools reporting

Review findings: dashboard sign-up and payout queries did not apply the selected period; Top users ranked by document count and exposed only rolling periods. The existing November credit migration already sets the free allowance to one, while the agreement landing page advertised three.

Changes are limited to admin reporting, reporting controls and free-credit UI information. No payment, credit-consumption, tenant or other operational functions were changed.

Deploy `supabase/migrations/20261219000000_admin_free_tools_filters.sql` before the application changes. It adds a separate, service-role-only reporting RPC; existing reporting and credit RPCs remain in place. The one-credit rule still depends on the existing `20261114000000_public_document_credit_expiry.sql` migration.

Custom dates include both selected Lagos calendar dates. Recent ranks by last completed document; exhausted lists active users whose selected tool has no free allowance remaining, ranked by recency. Exhaustion is a current status, not a claim that exhaustion occurred during the date range. Historical free usage is retained and may exceed the current one-credit allowance.

Regression checks: `node scripts/check-admin-reporting.mjs`. For database checks, run `psql <new-disposable-database> -v ON_ERROR_STOP=1 -f scripts/check-admin-reporting.sql` as its local administrator. That fixture creates simplified tables and test roles and must never run against the application database.

Local regression and PostgreSQL 18 query checks passed. TypeScript reports the two pre-existing fixture errors in `src/server/repositories/manager-overview.test.ts` at lines 41 and 58, with no errors reported in the changed implementation. No live database migration was applied.
