# Tenant review and availability checks

Apply `supabase/migrations/20261218000000_delete_landlord_tenant_under_review.sql` to the BOPA database before deploying the new server actions. No live database changes were made during implementation.

Run the availability checks from the project root:

```powershell
node scripts/tenant-review-checks/availability.mjs
```

For the deletion checks, use a **new, disposable PostgreSQL database** and a local administrator connection. Never run the fixture against an application database: it creates simplified tables and test roles.

```powershell
psql <disposable-database-connection> -v ON_ERROR_STOP=1 -f scripts/tenant-review-checks/fixture.sql -f supabase/migrations/20261218000000_delete_landlord_tenant_under_review.sql -f scripts/tenant-review-checks/assertions.sql
```

Coverage: landlord ownership, review status, existing tenancy protection, permanent deletion and cascading guarantor/token cleanup, notification removal, apartment release, preserving another occupant, stale vacant status, open claims, applicant reservations, ended/archived tenancies, empty availability, and database errors.

Deletion covers tenant/application rows and their database-owned dependent rows. Existing platform audit history and uploaded storage objects are retained; this is not a complete personal-data erasure workflow. Approval continues to retain the accepted tenant and proceed with tenancy setup.

Validation on 18 December 2026: availability checks, isolated PostgreSQL 18 deletion checks, and ESLint on changed files passed. The full TypeScript check reported two existing fixture typing errors in `src/server/repositories/manager-overview.test.ts` at lines 41 and 58, with no errors in the changed implementation.
