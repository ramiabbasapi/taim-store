# TAIM STORE — Phase 16 launch gate

## Changes
- Added `/api/health/ready`, a no-store readiness endpoint that verifies a Supabase round-trip without exposing credentials or raw errors.
- Kept `/api/health` as process liveness to avoid restart loops during database incidents.
- Extended the production smoke script to require the readiness endpoint.
- Updated release documentation.

## Deployment sequence
1. Back up the existing Supabase project and record the currently applied migrations.
2. Compare the database migration history with `supabase/000_base_schema.sql` through `014_merchant_api.sql`. Never rerun the base schema on an existing database; apply only missing migrations in order, first on a staging clone.
3. Set Railway web-service variables from `.env.example`; do not expose service-role or provider secrets in `NEXT_PUBLIC_*` variables.
4. Deploy the application to a staging service or a rollback-capable deployment.
5. Verify `/api/health` and `/api/health/ready`, then run `npm run smoke:production -- https://STAGING_HOST`.
6. Run authenticated tests for registration/login, password reset/email delivery, checkout/idempotency, wallet ledger, deposits, admin permissions, storage privacy, provider sandbox fulfillment, and Merchant API isolation.
7. Promote to production only after CI (`npm ci`, typecheck, lint, build, tests) passes and a backup/restore path is confirmed.

## Important limits
- No access to the user's Railway, Supabase or GitHub projects was available in this workspace; no remote deployment, migration, environment variable or production data was changed.
- Local dependency installation timed out in this workspace, so a Next.js build and TypeScript typecheck have not been verified here.
- The readiness endpoint is not a full migration or financial-integrity check.
