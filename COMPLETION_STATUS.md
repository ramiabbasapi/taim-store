# TAIM STORE — Delivery status and production handoff

## Latest legacy-RPC remediation snapshot

- Added additive migration `supabase/021_legacy_rpc_security_hardening.sql`
  and rollback-only staging regression script
  `supabase/tests/021_legacy_rpc_security.sql`; migrations 000–020 were not
  edited. The verifier now expects 22 ordered migrations and eight SQL test
  files.
- Migration 021 retires the obsolete authenticated order/deposit/admin RPCs
  and the superseded service-role stock reservation RPC, removes direct API
  execution of the generic admin logger and VIP refresh helper, revokes API
  execution from public-schema trigger functions, and sets every existing
  public-schema `SECURITY DEFINER` function to
  `search_path = pg_catalog, pg_temp`.
- Added `admin_log_provider_action(text,jsonb)`, which requires the database
  caller's `providers.manage` permission, validates the action/details against
  an allowlist, verifies provider ID/code consistency, and records `auth.uid()`
  rather than caller-supplied identity. Provider admin actions now use it and
  surface audit-write failures.
- SQL test 021 now covers positive service-role worker/quota/automatic-top-up
  operations; API-role denials; stock checkout, replay and shortage rollback;
  failed-provider refund eligibility, wallet/ledger effects and duplicate
  rejection; all five provider audit actions and malformed/spoofed inputs; and
  legacy logger/VIP/trigger/RPC permissions. It also checks sequential
  refund/requeue exclusion and duplicate worker completion. These cases are
  authored and locally inspected only; true two-session races are documented
  in `FINAL_PRE_PRODUCTION_AUDIT.md` but have not been run.
- Local checks rerun after the latest SQL-test and audit changes:
  `npm.cmd test` (14 passed, 0 failed), `npm.cmd run check:worker`,
  `npm.cmd run verify:migrations` (22 ordered migrations and 8 SQL test files),
  `npm.cmd run lint`, `npm.cmd run typecheck`, and `npm.cmd run build` all
  exited 0. `npm ci` was not run; installed dependencies and the lockfile were
  present.
- The migration verifier checks file sequence/presence only; it does not parse
  or execute SQL.
- A focused static security review found no confirmed vulnerabilities in the
  reviewed migration 021/test 021 scope; it did not execute SQL or validate
  deployed ACLs, behavior, or concurrency.
- Static compatibility review found no broken object resolution from the
  SECURITY DEFINER search-path change. Internal definer calls to `log_admin`
  and `refresh_customer_vip` rely on shared function ownership; verify actual
  deployed ownership and these calls in staging.
- **Database validation remains pending:** migration 021 and SQL test 021 have
  not been executed. No PostgreSQL client or known staging connection is
  available. Do not treat static SQL review or the migration-file verifier as
  proof of database behavior.
- Migration and test source files were added, but no database migration or
  SQL test was executed. No deployment, production data/service, credential or
  secret was changed.
- **Release status: READY FOR STAGING; NOT READY FOR PRODUCTION.** Staging must
  validate migration application, exact deployed ACLs, RLS, all SQL regressions,
  transaction and concurrency behavior, and the admin logging replacement
  before any production release.

The phase notes below preserve historical checkpoints; the audit snapshot above
is the current verification state.

This repository is the continued source tree from the supplied TAIM STORE project. It is not a clean-room rebuild. Migrations are additive and must be applied in order only after checking which migrations have already run.

## Implemented in source

- Phase 14: customer-owned Merchant API keys (SHA-256 digests, one-time secret display, revocation), read-only catalog/orders endpoints, restricted scopes and atomic per-key minute quota. See `MERCHANT_API_PHASE14.md`.

- Phase 13 security hardening: direct `user_roles` privilege-escalation guard, provider URL restrictions, browser security headers, and GitHub Actions CI workflow.

- Next.js App Router, TypeScript, Supabase SSR authentication and Railway web/worker configuration.
- Product/category catalog, customer orders, checkout RPCs with server-side pricing/idempotency, provider queue/worker and generic provider adapter.
- Provider management and product-to-provider mapping screens.
- USD/SYP quote currency and exchange-rate snapshots; VIP 1–6 configuration, completed-order lifetime spend progression, manual VIP override and wholesale flag.
- Manual wallet deposits, private proof upload, reviewer workflow, USD wallet credit conversion snapshots and immutable ledger entries.
- Customer withdrawals and admin review/rejection refund path.
- Customer support tickets, internal staff notes and in-app notifications.
- Admin dashboard, users, catalog, banners, orders/refunds, roles/permissions, withdrawals, settings and logs.
- Public product image storage with permission-gated upload and safe file validation.
- Google OAuth entry point and TOTP MFA enrollment/challenge; verified MFA users must have an `aal2` session for protected admin actions.

## Requires external provider setup or decisions

- **Google OAuth:** configure Google client credentials and redirect allow-list in Supabase Auth.
- **Supabase production:** compare migration history and validate migrations 000–021 on staging before any production rollout; configure Auth email templates, site URL, redirect URLs, storage and RLS.
- **Railway:** create separate web and worker services, set environment variables, configure health checks and observe worker logs.
- **Real provider API fulfillment:** generic adapter exists, but each provider needs its API contract, auth mode, endpoints, response mapping, idempotency behavior and sandbox tests. OAuth2/HMAC/polling/webhooks/catalog sync are not claimed as implemented.
- **Automatic wallet payments:** disabled until a real payment gateway is selected and its API/webhook signature contract is supplied. Manual deposits remain the supported flow.
- **Wallet model:** customer balance remains USD-denominated; SYP is used for order quotes and deposit conversion snapshots, not a separate multi-currency balance ledger.
- **Merchant API:** customer-owned API keys and read-only catalog/order endpoints exist. External merchant order creation, callbacks, and settlement still require a separately defined contract.
- **Push notifications:** in-app notifications are implemented; browser push/VAPID subscriptions and delivery are not.
- **MFA recovery:** TOTP challenge and enrollment exist; recovery-code UX and mandatory enrollment policy are not.
- **Localization:** many catalog/admin fields are bilingual, but the entire application is not yet a complete runtime Arabic/English i18n system.

## Required before production

1. Install dependencies successfully (`npm ci`) and pass `npm run typecheck`, lint and `npm run build` in a clean Node 20+ environment.
2. Compare the live migration history, apply only missing migrations 000–021 to a disposable/staging Supabase project in order, then run SQL/RLS tests as anon, normal user, staff roles and service role, including `supabase/tests/021_legacy_rpc_security.sql`.
3. Test signup/email confirmation/password reset, Google OAuth, TOTP enrollment/challenge/removal, and recovery procedures.
4. Test deposit proof upload, rejection cleanup, approval, withdrawal rejection refund, checkout idempotency, refund idempotency and concurrent wallet operations.
5. Test provider fulfillment only against each provider's sandbox; ambiguous timeouts must remain manual-review cases.
6. Configure secrets only in Railway/Supabase secret stores. Never commit `.env` files or provider credentials.
7. Back up the database before production migrations and deploy the worker separately from the web service.

## Current verification boundary

- Provider tests before Phase 13: 8 passed. Phase 13 local test suite: 13 passed, 0 failed.
- Worker, adapter and provider URL helper JavaScript syntax checks: passed.
- TypeScript/TSX syntax transpilation: 84 files, zero syntax diagnostics after Phase 13 changes. This is not a full typecheck.
- Full typecheck/lint/build: not verified locally; `npm ci` timed out in this workspace. The new GitHub Actions workflow is configured to run these checks in a clean Node 20 environment.
- PostgreSQL/Supabase migrations, Storage policies, Auth MFA and external providers: not executed against a live or staging service here.
- No production database, GitHub repository or Railway deployment has been changed.


## Phase 13 verification boundary

- `npm run check:worker`: passed.
- `npm test`: 13 passed, 0 failed (includes provider URL restrictions).
- `npm ci --ignore-scripts --no-audit --no-fund`: timed out; no claim of successful dependency installation.
- Full TypeScript, lint and Next.js build: pending clean CI execution.
- Migration 013 and its staging SQL test: authored but not executed against PostgreSQL/Supabase.
- DNS rebinding and outbound network isolation require deployment-level egress controls; URL validation alone does not fully solve SSRF.


## Phase 14 verification boundary

- `npm test`: 13 passed, 0 failed.
- Worker JavaScript syntax checks: passed.
- TypeScript/TSX syntax transpilation: 90 files, zero syntax diagnostics.
- Full `tsc --noEmit`: blocked because project dependencies and ambient types are not installed in this workspace (Next.js, React, Supabase, Zod, Node types).
- Migration 014, service-role quota RPC, API-key ownership isolation and endpoint behavior have not been run against PostgreSQL/Supabase.
- No production database, GitHub repository or Railway deployment was changed.

## Recovery verification checkpoint — before migration 020 work

- [x] Preserved the existing implementation through migration 019; no reset, deletion, deployment, secret change, or database migration was performed.
- [x] `npm test`: 14/14 provider tests passed.
- [x] `npm run check:worker`, `npm run verify:migrations` (20 ordered migrations, 6 SQL regression files), and `npm run typecheck` passed.
- [x] `npm run build` passed. ESLint passed with 0 errors and 31 non-blocking warnings after including `.mjs` files in the lint target.
- [x] Documented migration 019 and its staging-only validation boundary in `README.md`.
- [ ] Execute `supabase/tests/019_financial_operations.sql` against a disposable/staging PostgreSQL/Supabase database after review; no local PostgreSQL client or staging connection is available here.
- [ ] Validate external provider payment/fulfillment and withdrawal operations in staging before any production rollout.

## Historical continuation status — migration 020 and application flows

- [x] Reviewed migrations 019/020 statically. Refunds now require a failed/rejected order, API/provider refunds require a failed queue job, and manual provider requeue locks the order before the queue to serialize against refunds.
- [x] Added atomic stock-code fulfillment and owner-only delivered-code reads, admin batch import/inventory UI, and customer order delivery display. Stock-code orders are capped at 100 units.
- [x] Updated the migration verifier for 21 ordered migrations and 7 SQL regression files.
- [x] `npm run typecheck` passed; `npm run lint` passed with zero warnings after typing the affected admin/payment flows.
- [x] `npm test` (14/14), `npm run check:worker`, and `npm run verify:migrations` passed.
- [x] `npm run build` passed after the final application changes.
- [x] Reviewed the storefront/admin responsive CSS breakpoints and mobile grid/navigation rules; all changed routes compile.
- [ ] Visual desktop/mobile interaction testing still needs an authenticated local/staging session with database-backed product and inventory data; it was not simulated against an unknown database.
- [ ] Run SQL regression scripts 019/020 only on a known disposable/staging database after comparing applied migration history. No staging credentials/database or PostgreSQL client are available; no SQL was executed.
- [ ] Validate external payment/provider behavior and run authenticated browser interactions with real product/inventory data on a known staging/local database. No deployment, production migration, secret change, or Git initialization was performed.
