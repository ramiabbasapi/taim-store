# MEGA API Integration — TAIM STORE

This adapter is for MEGA game/service fulfillment only. It is not a wallet deposit or payment gateway.

## Provider setup

Create a provider in **Admin → API Providers** with:

- Name: MEGA GAME
- Code: `mega_game`
- Base URL: `https://mega-game.net`
- Adapter: `mega_api`
- Service type: `game_topup`
- Authentication: `api_key_header`
- API key header: `apiToken`
- Secret reference: `MEGA_API_TOKEN`
- Request catalog endpoint: `/api/fastapi/products`
- Mode: keep `sandbox` until the account, PIN, and provider catalog are verified; switch to `live` only before accepting real API orders.

Add the actual token as a Railway server-side variable named `MEGA_API_TOKEN`. Never paste the token into the admin JSON fields, source code, GitHub, or chat. The adapter sends the token only in the `apiToken` request header and never writes it to logs.

MEGA requires an active provider account and a configured PIN before order creation. Complete those steps in the MEGA account dashboard.

## Catalog and product mapping

Use **Import / Update Catalog** to call `GET /api/fastapi/products`. The catalog importer preserves each raw product record and the documented `daynamicFields` property in provider metadata.

The documentation supplied for this integration does not include a complete sample JSON body for the products endpoint. If automatic import cannot identify the product array or product ID/name/price fields, set `catalog_products_path` and `catalog_mapping` in the provider's request JSON to the exact paths returned by MEGA. Do not invent product IDs or dynamic-field names.

After importing, open **Admin → Product Mapping** and link each TAIM product to its MEGA provider product. Define the product's required fields using the exact keys in `daynamicFields` (for example `Player_ID`). Those field keys are sent directly as MEGA query parameter names.

## Order creation and idempotency

The worker calls:

`GET /api/fastapi/requestorder/{product_id}/params`

It sends `qty`, each mapped dynamic field, and the stable queue UUID as query parameters. The UUID is generated once when the internal provider queue row is created and is reused for every safe retry of that order.

A duplicate response with HTTP 201 and `error: true` is treated as the existing order when MEGA returns its `order_number` and status. It is not treated as a new failure.

If the worker is retried after an uncertain attempt, it checks `checkordersbyuuid` first. It only resends the creation request if MEGA returns no order for that same UUID.

## Status checks

- Preferred polling: `GET /api/fastapi/checkorders?order_ids={order_number}`
- Recovery lookup: `GET /api/fastapi/checkordersbyuuid?uuids={uuid}`
- Detail fallback: `GET /api/fastapi/order/{id-or-order_number-or-uuid}`

`processing`, `pending`, and `awaiting_response` remain in the provider queue for polling. `completed` completes the TAIM order. `cancelled` or final provider failures are moved to manual review; an administrator must verify the provider result before any retry or refund action.

## Error handling

- 401 / 403 / 400 / 404 / 422: do not automatically repeat the order.
- 429: retry only after the supplied `retry_after` delay.
- 500, timeout, or network failure: mark for manual review; never create a new UUID.
- Stale worker lease: move to manual review because the provider outcome may be unknown.

## Safe activation checklist

1. Save `MEGA_API_TOKEN` in Railway Variables.
2. Confirm MEGA account activation and PIN setup.
3. Save the provider with the exact settings above.
4. Test provider connection and import catalog.
5. Map a real internal product and its exact dynamic fields.
6. Confirm the provider account balance and product price in MEGA.
7. Switch provider mode to `live` and activate only when ready.
8. Place a controlled real order only after all of the above; no real MEGA order is sent by CI tests.
