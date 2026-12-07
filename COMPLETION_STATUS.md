# TAIM STORE — Delivery status and production handoff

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
- **Supabase production:** apply migrations 000–013 in the correct order after staging validation; configure Auth email templates, site URL, redirect URLs, storage and RLS.
- **Railway:** create separate web and worker services, set environment variables, configure health checks and observe worker logs.
- **Real provider API fulfillment:** generic adapter exists, but each provider needs its API contract, auth mode, endpoints, response mapping, idempotency behavior and sandbox tests. OAuth2/HMAC/polling/webhooks/catalog sync are not claimed as implemented.
- **Automatic wallet payments:** disabled until a real payment gateway is selected and its API/webhook signature contract is supplied. Manual deposits remain the supported flow.
- **Wallet model:** customer balance remains USD-denominated; SYP is used for order quotes and deposit conversion snapshots, not a separate multi-currency balance ledger.
- **API Stores / merchant API:** no external merchant API-key product or public merchant order API is exposed yet. This requires a precise merchant authentication, scopes, quotas, callback and settlement contract.
- **Push notifications:** in-app notifications are implemented; browser push/VAPID subscriptions and delivery are not.
- **MFA recovery:** TOTP challenge and enrollment exist; recovery-code UX and mandatory enrollment policy are not.
- **Localization:** many catalog/admin fields are bilingual, but the entire application is not yet a complete runtime Arabic/English i18n system.

## Required before production

1. Install dependencies successfully (`npm ci`) and pass `npm run typecheck`, lint and `npm run build` in a clean Node 20+ environment.
2. Apply migrations 000–013 to a disposable/staging Supabase project in order, then run RLS tests as anon, normal user, staff roles and service role.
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
