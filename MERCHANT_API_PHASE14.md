# TAIM STORE — Phase 14 Merchant API

## Delivered

- Per-customer API keys with one-time secret display. Only a SHA-256 digest is persisted; the raw key is never stored.
- Key scopes are restricted by database constraint to `catalog.read` and `orders.read`.
- Authenticated customer page at `/account/developer` to create and revoke keys.
- `GET /api/v1/catalog`: returns a limited, public-safe active product projection.
- `GET /api/v1/orders?limit=20`: returns only the authenticated key owner's orders and a minimal safe projection.
- Atomic per-key rate limiter: 60 requests per minute by default; server-side service-role only RPC.
- Invalid credentials, insufficient scopes and rate limits return structured errors. API responses use `Cache-Control: no-store`.

## Migration

Apply `supabase/014_merchant_api.sql` after migrations 000–013 on a disposable/staging project. Do not apply it to production before checking the existing migration state and taking a backup.

## Example

```bash
curl https://YOUR_DOMAIN/api/v1/catalog \
  -H 'Authorization: Bearer taim_<12-hex-prefix>.<secret>'

curl 'https://YOUR_DOMAIN/api/v1/orders?limit=20' \
  -H 'Authorization: Bearer taim_<12-hex-prefix>.<secret>'
```

## Deliberate limitations

- No API order creation, wallet debit, refunds, merchant settlement, callbacks or webhooks are exposed in this phase.
- Keys are user-owned integrations, not a full multi-tenant merchant settlement product.
- Rate limiting is per key and minute; add gateway-level IP/network throttling for production.
- Key issuance and API routes require `SUPABASE_SERVICE_ROLE_KEY` on the server. Never expose it to browser code.
- Run staging tests for migration permissions, service-role RPC execution, owner isolation, key revocation and concurrent quota increments before production.
