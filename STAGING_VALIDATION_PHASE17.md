# TAIM STORE — Phase 17: Staging validation toolkit

## Purpose

Phase 17 prepares repeatable repository-side checks and a safe staging checklist. It does not connect to, modify, or certify the user's live Supabase or Railway projects.

## Changes in this phase

- Added `.env.example` with the four required application variables and explicit server-only secret guidance. All values are placeholders.
- Added `scripts/verify-migrations.mjs` and `npm run verify:migrations`. It verifies that migration files `000` through `014` exist exactly once, are non-empty, follow the naming convention, and that the two existing SQL regression test files are present and non-empty.
- Added the migration-package check to GitHub Actions CI.
- Preserved the existing database migrations and application data model. No migration SQL was edited or executed in this phase.

## Local checks

Run with Node 20 or newer:

```bash
npm ci
npm run preflight
npm run verify:migrations
npm run check:worker
npm test
npm run typecheck
npm run lint
npm run build
```

`npm run preflight` requires real-shaped environment values. For CI or a local structural check, use placeholders only; placeholders do not authenticate to Supabase.

## Staging-only procedure (operator must perform)

1. Create a separate Supabase staging project and a verified backup/restore point for production.
2. Inspect the staging project's migration history. Compare it with `supabase/000_base_schema.sql` through `supabase/014_merchant_api.sql`.
3. Apply only missing migrations, in order, to staging. Never rerun `000_base_schema.sql` on an initialized database. Review SQL and grants before each application.
4. Configure staging Auth redirect URLs and email delivery. Configure private Storage buckets/policies.
5. Configure Railway staging variables from `.env.example`; enter actual secrets only in Railway's variable manager. Do not place service-role/provider secrets in `NEXT_PUBLIC_*`.
6. Deploy the exact commit whose CI checks passed. Confirm `/api/health` and `/api/health/ready`, then run `npm run smoke:production -- https://STAGING_HOST`.
7. Execute the manual scenarios in `README.md` under “Mandatory staging test matrix”, retaining request IDs, order IDs, ledger references and redacted logs.
8. Test backup restoration in a disposable environment. Do not promote until all financial and access-control tests pass.

## Release blockers still requiring external staging access

- Full install, TypeScript, ESLint and Next.js production build must pass in a Node 20+ environment.
- SQL migrations and SQL regression tests must be executed against a disposable PostgreSQL/Supabase staging project.
- RLS, Storage privacy, Auth email/OAuth, concurrent checkout/idempotency, wallet ledger invariants, deposit/withdrawal review and provider sandbox fulfillment require authenticated integration tests.
- Provider-specific adapters, signed webhook verification, automatic payment rails and merchant write operations remain unapproved for production until implemented and separately tested.

## Safety statement

No production database, customer profile, wallet balance, order, ledger entry, provider account, Railway service or GitHub repository was changed by this phase. Passing the repository checks is not a production certification.
