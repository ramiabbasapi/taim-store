# TAIM STORE — Phase 14 audit report

## Scope

Added a read-only Merchant API foundation. This release intentionally does not allow external merchants to place orders, debit wallets, issue refunds, or settle balances.

## Security controls added

- API secrets are generated with Node crypto and shown once at creation.
- Only SHA-256 digests are stored; bearer secrets are compared using `timingSafeEqual`.
- Key records are user-owned and revocable. Only safe metadata is shown on the account page.
- Scopes are constrained in PostgreSQL to `catalog.read` and `orders.read`.
- The orders endpoint filters strictly by the API key owner's user ID and returns a minimal field projection.
- The catalog endpoint returns a limited projection of active, non-archived products.
- A service-role-only PostgreSQL RPC enforces an atomic 60-request/minute per-key quota.
- Disabled, expired, revoked, banned and frozen accounts cannot use the API.
- Responses are marked `Cache-Control: no-store`.

## Files added

- `supabase/014_merchant_api.sql`
- `supabase/tests/014_merchant_api_quota.sql`
- `src/lib/merchant-api.ts`
- `src/app/api/v1/catalog/route.ts`
- `src/app/api/v1/orders/route.ts`
- `src/app/account/developer/page.tsx`
- `src/app/account/developer/KeyManager.tsx`
- `src/app/account/developer/actions.ts`
- `MERCHANT_API_PHASE14.md`

## Verification

- `npm test`: 13 passed, 0 failed.
- Worker syntax checks: passed.
- TypeScript/TSX syntax transpilation: 90 files, 0 syntax diagnostics.
- Full TypeScript typecheck: not completed because dependencies/type declarations are absent in the workspace.
- PostgreSQL migration, quota concurrency, RLS/service-role grants and HTTP integration tests: not executed; staging verification is required.

## Remaining work

A production merchant platform still needs merchant onboarding/approval, order-creation scopes, wallet/settlement model, webhook signing and retries, per-merchant quotas/limits, IP allowlists, API versioning and provider-specific sandbox testing. Do not grant order-write scopes until these controls and financial invariants are implemented and tested.
