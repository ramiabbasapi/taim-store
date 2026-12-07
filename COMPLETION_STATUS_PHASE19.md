# TAIM STORE — Phase 19 delivery status

## Implemented in this source package

- **Administrator onboarding:** ordinary registration remains customer-only. `scripts/bootstrap-admin.sql` promotes one already-confirmed account by exact email; see `ADMIN_ACCOUNT_SETUP.md`.
- **Admin experience:** separate responsive admin shell/sidebar; storefront header/footer/mobile navigation are not rendered on `/admin/*` routes. Navigation is permission-filtered and every page still enforces server-side permissions.
- **Storefront presentation:** updated dark/premium visual system, responsive cards, product cover images, logo across header/footer/auth screens, configurable brand colors, hero text, announcement, feature cards, SEO, footer and contact information.
- **Admin content controls:** store identity, logo URL, colors, hero, announcement, feature text, footer/about/contact, maintenance/registration flags, banners, categories, product details and images.
- **Product API mapping:** each API product can select a provider, supplier SKU or provider-product reference, and its own field map. Products without a provider remain manual. The `/admin/mapping` screen remains available for required/optional field definitions.
- **Provider response bug:** the order worker now reads `providers.response_config`, matching the admin form. A regression test covers this mismatch.
- **Wallet methods:** `/admin/payment-methods` manages manual and provider-backed methods. Manual deposits retain proof upload and admin approval. API methods create a checkout link and remain pending until a signed provider callback.
- **Deposit webhook:** `/api/webhooks/deposits/<provider-code>` verifies HMAC-SHA256, matches provider reference, amount and currency, protects against duplicate event IDs, and calls a service-role-only settlement RPC. The RPC credits the wallet and writes the ledger entry atomically.
- **Migration 016:** additive provider links/configuration, webhook event table, permission policies and service-role-only deposit initiation/settlement RPCs. Existing manual methods and historical top-ups are preserved.

## Local checks completed

- `scripts/verify-migrations.mjs`: passed, migrations 000–016 and four SQL regression files found.
- `npm test`: 14/14 passed.
- `npm run check:worker`: passed.
- TypeScript/TSX syntax parse using the installed TypeScript compiler API: 95 files parsed, no syntax diagnostics.
- Production preflight with placeholder-shaped environment variables: passed (shape check only).
- ZIP integrity: checked after packaging.

## Not verified here — required before production

- `npm ci` timed out in this environment; therefore a complete dependency-backed `npm run typecheck`, `npm run lint`, and `npm run build` could not be completed.
- Migration 016 and SQL regression test 016 have not been executed against PostgreSQL/Supabase.
- No live Supabase project, Railway deployment, email verification, RLS policy matrix, provider sandbox credentials, payment gateway, or webhook delivery was available for end-to-end testing.
- The generic connector is configurable, not certified for an arbitrary supplier. Each provider's API field names, response paths, idempotency semantics, and HMAC webhook format must be matched to that provider's documentation and verified in Sandbox.
- The exact reference site `https://alzaeemstore.com` could not be opened by the available page retrieval service. The redesign uses a premium digital-store layout and the indexed site description as context; pixel-identical reproduction cannot be claimed.

## Safe rollout

1. Keep a backup of Supabase and compare the live migration history.
2. If 000–015 are already applied, apply **016 only** to Staging. Never rerun `000_base_schema.sql` or already-applied migrations.
3. Run SQL tests 013, 014, 015 and 016 in Staging.
4. Register the intended administrator and follow `ADMIN_ACCOUNT_SETUP.md`.
5. Configure provider secrets as Railway server-side variables. Never put secrets in `NEXT_PUBLIC_*`, JSON mappings, or chat messages.
6. Test product fulfillment and automatic deposits with provider Sandbox credentials. Do not enable Live until success, rejection, timeout, duplicate callback, amount mismatch and reconciliation cases pass.
7. Complete `npm ci`, typecheck, lint, build and the authenticated staging matrix before production traffic.
