# TAIM STORE — Phase 18: Financial Integrity & Security Hardening

## Included changes

- Added additive migration `supabase/015_financial_integrity_hardening.sql`.
- Replaced the withdrawal-review RPC so a rejected withdrawal is reversed once, with a unique ledger idempotency key and a recorded `balance_after` snapshot.
- Replaced the order-refund RPC so an existing refund ledger key causes a fail-closed error before the wallet is credited again.
- Replaced the withdrawal-request RPC with server-side payout-detail validation and a ledger entry containing `balance_after` and an idempotency key.
- Replaced the top-up approval RPC so an existing top-up ledger key causes a fail-closed error instead of being silently ignored after a balance update.
- Explicitly revoked execution of the protected financial RPCs from `PUBLIC` and `anon`, then granted execution to `authenticated`. Permission checks remain inside the admin RPCs.
- Added `supabase/tests/015_financial_integrity.sql`, a staging catalog regression test for function definitions and anonymous-role grants.
- Deposit proof uploads now verify file signatures (JPEG/PNG/WEBP/PDF) in addition to the browser MIME type. Transaction reference validation now matches the database's accepted 6–64 character format.

## Safety and compatibility

- Migration 015 is additive and uses `CREATE OR REPLACE FUNCTION`; it does not drop/recreate financial tables, rewrite balances, delete ledger history, or backfill customer data.
- Existing function signatures are preserved so existing callers continue to use the same RPC names and argument types.
- A duplicate financial ledger key now stops the transaction. It is not automatically repaired; inspect the affected top-up/order/withdrawal and ledger rows on staging before taking corrective action.
- The migration has **not** been executed against the user's Supabase project from this environment.

## Checks performed in this workspace

- Migration package verifier: passed (migrations 000–015 and required SQL regression files found).
- Node worker test suite: passed, 13/13.
- Worker JavaScript syntax checks: passed.
- Environment preflight with placeholder values: passed. This validates variable shape only.
- `npm ci`: timed out in the execution environment. Therefore TypeScript, ESLint, and Next.js production build are not certified here.
- SQL regression test 015 is provided for manual staging execution after migration 015; it was not run here because no PostgreSQL/Supabase connection is available.

## Required staging rollout

1. Take a verified Supabase backup and confirm the restore procedure.
2. Compare the live migration history with repository migrations 000–015. Do not rerun the base schema or blindly replay already-applied migrations.
3. Apply only missing migrations, in order, to a staging project. Migration 015 must run after 014.
4. Run `supabase/tests/015_financial_integrity.sql` in staging using an authorized SQL session.
5. Run the existing SQL tests 013 and 014 as applicable.
6. Test with disposable accounts: successful and rejected top-up, duplicate top-up review, successful and rejected withdrawal, duplicate withdrawal review, refundable order, duplicate refund attempt, completed-order refund rejection, and concurrent checkout with the same idempotency key.
7. Reconcile `profiles.balance` against ledger movements for the test accounts before proceeding.
8. Run `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm test`, `npm run check:worker`, and `npm run verify:migrations` in the deployment environment.
9. Deploy to Railway staging, execute authenticated smoke tests, then decide on production rollout only after all checks pass.

## Important launch boundary

This phase improves the financial RPC paths in the repository but does not prove the live database schema, RLS policies, Auth/MFA setup, payment settlement, provider fulfillment, Railway deployment, or backup restoration. Do not treat the ZIP as production-certified until the staging checklist passes.
