# TAIM STORE - Final Pre-Production Audit

## Final status: READY FOR STAGING — NOT READY FOR PRODUCTION

The confirmed legacy RPC bypass has been addressed in source by additive
migration `021_legacy_rpc_security_hardening.sql`; migration 021 and its
regression test still require execution against a known disposable/staging
Supabase database. The source change is not evidence that deployed ACLs,
database function behavior, or concurrency safeguards passed. Do not apply
this migration to production before staging review and validation.

## 1. Verified workspace and evidence

- Audited the project at `C:\Users\PC\Pictures\TAIM STORE`. Migrations
  `000_base_schema.sql` through `021_legacy_rpc_security_hardening.sql` are
  present, as are eight SQL regression files (013-016, 018-021).
- `package.json`, `package-lock.json`, README, completion history, migration
  verifier, Next.js/Railway configuration, the Merchant API/webhook routes,
  checkout, wallet/deposit/withdrawal, stock-code, provider worker and admin
  permission/MFA paths were inspected.
- `node_modules` and `package-lock.json` were already present. **`npm ci` was
  not run in this audit**; the current pass therefore verifies the installed
  workspace, not a clean dependency installation. Historical notes about an
  `npm ci` timeout are not evidence of a current failure or success.
- Node was `v24.20.0`; npm was `11.19.0`. The package engine allows Node `>=20`.
- No `.git` directory is present. Git status/diff and a definitive inventory of
  pre-existing versus newly changed files are unavailable. No Git operation,
  database migration execution, deployment, production service, or secret
  change was performed.
- `psql` is not installed. No staging database credentials were available or
  used. No SQL regression script or migration was executed.
- A focused independent static security review of migration 021 and test 021
  reported no confirmed vulnerabilities. Its scope was source-only; it could
  not verify deployed grants, PostgreSQL execution, RLS behavior, or races.

## 2. Local verification actually run

| Command | Exit code | Result |
|---|---:|---|
| `npm.cmd test` | 0 | 14 tests passed, 0 failed |
| `npm.cmd run check:worker` | 0 | Worker, adapter and URL-helper syntax checks passed |
| `npm.cmd run verify:migrations` | 0 | 22 ordered migration files (000–021) and 8 SQL test files found; repository consistency only |
| `npm.cmd run typecheck` | 0 | TypeScript check passed |
| `npm.cmd run lint` | 0 | ESLint passed; no warnings or errors printed |
| `npm.cmd run build` | 0 | Next.js 15.5.29 production build completed |
| `npm ci` | Not run | `node_modules` and lockfile were present; no clean install is claimed |

The current typecheck and build were run sequentially, avoiding the earlier
audit's overlapping `.next/types` race (that earlier typecheck exited 2; its
subsequent rerun passed). `npm run verify:migrations` checks repository
filenames and test-file presence only. `npm run preflight` was not run because
this workspace has no configured deployment environment; it validates
variable shape, not credentials or service connectivity. The GitHub Actions
workflow specifies Node 20 and `npm ci`, but was not run in this audit.

## 3. Migration sequence and static database review

The repository sequence is contiguous:

1. `000_base_schema.sql` - initial schema and legacy RPCs; **fresh database
   baseline only**, not safe to rerun over an existing installation.
2. `001_full_migration.sql` - RBAC, catalog extensions, orders, ledger,
   providers, digital codes, storage and policies.
3. `002_orders_v2.sql` - idempotent wallet checkout and initial refund RPC.
4. `003_provider_queue.sql`, `004_provider_execution.sql`,
   `005_provider_admin_logs.sql` - queue, worker lease, outcome and admin flows.
5. `006_currency_vip.sql`, `007_atomic_checkout_currency.sql`,
   `008_wallet_deposits_ledger.sql`, `009_vip_support_notifications.sql`,
   `010_admin_catalog_users.sql`, `011_admin_operations.sql`,
   `012_storage_catalog_security.sql`, `013_rbac_privilege_escalation_guard.sql`,
   `014_merchant_api.sql`, `015_financial_integrity_hardening.sql`,
   `016_provider_payment_methods.sql`, `017_store_images.sql`,
   `018_favorites.sql`, `019_financial_operations_repair.sql`,
   `020_stock_code_fulfillment_and_refund_guard.sql`, and
   `021_legacy_rpc_security_hardening.sql`.

The later migrations depend on tables/functions introduced earlier. The
sequence above is a source-file dependency order, **not proof** of what has
been applied to any Supabase project. Check the target project's migration
history before applying anything.

Static findings:

- Checkout v3 locks the customer's profile before balance checks, checks
  idempotency after the lock, calculates prices server-side, and writes the
  order, balance change and ledger entry in one transaction. Migration 021
  revokes the old checkout and deposit RPCs from all API roles.
- Current top-up approval, withdrawal review/reversal, and refund functions
  lock the financial request/order, update the balance and append ledger
  entries transactionally, and use unique idempotency keys or request status
  to prevent repeated settlement. Fee calculation is applied in migration
  019's replacement functions.
- Provider order completion and definitive failure are fenced by queue
  lock tokens. Ambiguous results move to manual review; the worker does not
  automatically retry ambiguous outcomes. Manual requeue requires an
  operator note and the provider-manager permission.
- Migration 020's `refund_order` allows only failed/rejected orders and
  provider/API orders additionally require a failed queue job. Migration 021
  removes the legacy `admin_set_order` entry point that could bypass this rule.
- Stock-code fulfillment selects exact matching inventory rows using
  `FOR UPDATE SKIP LOCKED`, updates them to sold and completes the order in the
  same transaction. An inventory shortage raises an exception and rolls back
  the order transaction. The customer-read policy joins sold codes to an order
  owned by `auth.uid()`. The existing unique index prevents duplicate
  `(product_id, code_value)` inventory rows.
- `digital_codes` has an availability index, but no `order_id` index was found.
  The customer history query looks up sold codes by order IDs; verify the query
  plan and add an index only if staging data/measurement justifies it.
- Merchant API keys store a SHA-256 digest (not the secret), compare digests
  with `timingSafeEqual`, bind orders to the key owner's user ID, support
  revocation/expiry/scopes, and call an atomic service-role quota RPC. No
  merchant write/settlement API is exposed.
- RLS is enabled for the reviewed sensitive tables, and sensitive service-role
  RPCs have explicit grants in the later migrations. These grants and policies
  have not been evaluated by PostgreSQL under real `anon`, `authenticated`,
  staff, and `service_role` sessions.
- Most earlier SQL tests primarily inspect catalog/function definitions and
  grants. Test 021 adds rollback-scoped behavioral checks for service-role
  worker/quota/top-up RPCs, stock checkout and replay, refund ledger behavior,
  and provider audit validation. It still does not prove true multi-session
  races or real Supabase JWT/RLS behavior. No SQL test ran in this workspace.

### Legacy RPC security remediation (migration 021)

Static inspection confirmed that `admin_set_order` and other obsolete RPCs
were explicitly executable by `authenticated` from migrations 000/002, despite
having no current application call sites. Migration 021 retires them without
editing migration history, and adds a narrow provider audit function. The
following is the source ACL intent; effective deployed ACLs still require the
test to run on the target PostgreSQL project.

| RPC/function | Previous explicit API grant | Migration 021 ACL | Current application usage |
|---|---|---|---|
| `place_order(int,text,int)` | `authenticated` | Revoked from PUBLIC, anon, authenticated, service_role | None; checkout uses `place_order_v3` |
| `place_order_v2(int,bigint,text,int,text)` | `authenticated` | Revoked from PUBLIC, anon, authenticated, service_role | None; checkout uses `place_order_v3` |
| `submit_topup(int,text,numeric,text)` | `authenticated` | Revoked from PUBLIC, anon, authenticated, service_role | None; deposits use `submit_topup_v2` |
| `admin_review_topup(bigint,boolean,text)` | `authenticated` | Revoked from PUBLIC, anon, authenticated, service_role | None; admin uses `admin_review_topup_v2` |
| `admin_set_order(bigint,text,text)` | `authenticated` | Revoked from PUBLIC, anon, authenticated, service_role | None; admin uses guarded refund/manual-completion RPCs |
| `admin_adjust_balance(uuid,numeric,text)` | `authenticated` | Revoked from PUBLIC, anon, authenticated, service_role | None |
| `admin_set_user(uuid,boolean,boolean)` | `authenticated` | Revoked from PUBLIC, anon, authenticated, service_role | None; user management uses `admin_set_user_state` |
| `admin_stats()` | `authenticated` | Revoked from PUBLIC, anon, authenticated, service_role | None |
| `reserve_digital_code(int,bigint,bigint)` | `service_role` | Revoked from PUBLIC, anon, authenticated, service_role | None; migration 020's atomic order trigger reserves inventory |
| `log_admin(text,jsonb)` | No API-role grant after the base migration's schema-wide revoke | Explicitly revoked from PUBLIC, anon, authenticated, service_role; definer-owner internal calls remain | Internal database functions only; provider actions migrated to the narrow RPC |
| `refresh_customer_vip(uuid)` and public trigger-returning functions | No intended API caller; some old migrations did not explicitly revoke every role | Explicitly revoked from PUBLIC, anon, authenticated, service_role | Trigger/internal calls only |
| `admin_log_provider_action(text,jsonb)` | New function | Authenticated only; checks database-derived `auth.uid()` and `providers.manage`; validates action and allowed details | `saveProvider`, `toggleProvider`, `testProvider` in `src/app/admin/providers/actions.ts` |

Migration 021 also sets `search_path = pg_catalog, pg_temp` on each existing
public-schema `SECURITY DEFINER` function. It preserves the pre-existing
service-role-only provider-worker, merchant-quota, and automatic-deposit
settlement grants; the regression test asserts those ACLs. Current application
calls for checkout, deposits, withdrawals, refunds, provider jobs, stock
inventory, user/VIP/support/settings operations were searched and matched to
the current guarded RPCs. No app call to a retired RPC remains.

A focused static compatibility review found no unqualified non-catalog
relation/function/type references in the reviewed SECURITY DEFINER bodies that
would fail under the new path. Internal calls to `log_admin` and
`refresh_customer_vip` remain possible through function-owner privileges when
the related functions share their migration owner. Source files cannot prove
deployed object ownership; verify that ownership and internal calls on staging.

Test 021 is authored and locally inspected. It checks legacy/public-inherited
ACL denial, `refresh_customer_vip`, `log_admin` and trigger-function direct
execution denial, API-role denial plus positive service-role calls for worker
claim/fail/complete/stale review, merchant quota and automatic top-up/webhook
settlement, stock checkout/replay/shortage, refund rejection in unsafe queue
states and successful/duplicate-refund ledger behavior, and all five provider
audit actions plus malformed/spoofed inputs. It also checks worker duplicate
completion and sequential refund/requeue exclusion. The assertions have **not**
been executed by PostgreSQL; the migration verifier is not a SQL parser or
database test. The script requires an active admin, two active ordinary
profiles, one ordinary VIP-1 profile with at least USD 10, an empty provider
queue, and a paused provider worker. It wraps fixtures in a transaction and
rolls them back.

The test script's sequential scenarios are not concurrency evidence. Run these
separate two-session races on a disposable staging project after seeding
dedicated test fixtures; retain both session outputs and verify final rows and
ledger balances:

1. **Same-key checkout:** In Session A call `place_order_v3` for a test user,
   product and idempotency key inside an open transaction; leave it open.
   In Session B call the same RPC with that same user/key. Commit A, then
   complete B. Both calls must resolve to one order ID with one debit and one
   order ledger row.
2. **Last stock code:** Seed exactly one available code and two funded
   ordinary users. Session A calls `place_order_v3` and leaves its transaction
   open while holding the reservation. Session B concurrently checks out the
   same product for the other user. Exactly one call may succeed; the other
   must report out-of-stock. Commit/roll back both sessions as appropriate,
   then verify one sold code, one order, and one debit only.
3. **Duplicate refund:** Seed one eligible failed provider/API order, failed
   queue job, and matching original order debit/ledger entry. Call
   `refund_order` for the same order concurrently from two authorized admin
   sessions. Exactly one call may credit the wallet; the other must reject as
   already refunded. Verify one refund ledger entry and reconciled balance.
4. **Refund versus requeue:** With an equivalent isolated failed order/job,
   concurrently call `refund_order` and `admin_requeue_provider_job`. Exactly
   one transition may succeed: either the order is refunded and the job stays
   failed, or it is requeued and the refund rejects. Neither outcome may
   produce both a refund credit and a live requeued job.
5. **Duplicate worker completion:** Claim one job as `service_role`, capture
   its lock token, then submit completion for that same job/token from two
   separate service-role sessions. Exactly one completion must succeed; the
   other must reject as stale. Verify one completed order and no duplicate
   fulfillment/ledger effect.
6. **Concurrent quota and webhook replay:** For a key one request below its
   quota boundary, submit two quota-consumption calls concurrently; only one
   may consume the final slot. Deliver the same signed payment event twice
   concurrently; verify a single settlement and ledger credit.

Use the application with two real staging JWTs for customer/admin operations
and separate service-role sessions for worker operations. Do not copy secret
values into audit output. These races, their expected outcomes, and the
single-session SQL assertions above are **pending** until actually run against
PostgreSQL.

## 4. Application integration and security review

- **Customer journeys:** registration, login, password reset and Google OAuth
  entry points exist; browsing includes category/search/product pages, details,
  favorites and checkout. Wallet flows include manual deposit proof, configured
  automatic-payment initiation/webhook settlement, withdrawals, history and
  export. Orders show status and owner-delivered stock codes. Account security
  supports TOTP enrollment/challenge.
- **Admin journeys:** pages and server actions use server-side permission
  checks for catalog, provider/payment configuration, orders, deposits,
  withdrawals, users, roles, pricing, banners, support, logs, VIP and stock
  inventory. No admin source file lacking a direct guard was found other than
  the shared layout; each admin page/action is individually guarded. Database
  RLS/RPC checks remain the authoritative second boundary.
- **MFA:** protected actions require `aal2` when that staff account has a
  verified TOTP factor. Enrollment is not mandatory for all staff; enforce a
  deployment policy/mandatory enrollment if the security baseline requires
  universal MFA.
- **Merchant API:** owner scoping is explicit in the orders query. Invalid-key
  and webhook request rate limiting is not implemented in these routes; add
  or verify edge/WAF limits before public exposure.
- **Deposit webhook:** signature is HMAC-SHA256 over the raw body with
  constant-time comparison; body size is bounded; settlement deduplicates
  `(provider_id,event_id)` and checks amount/currency. There is no signed
  timestamp/replay-age check. Exact event replay is deduplicated in the
  database, but event-ID uniqueness and provider retry semantics require
  sandbox verification.
- **Provider integration:** one generic HTTP adapter supports the implemented
  auth/request/response shapes. HMAC request signing and provider-specific
  flows are not implemented. DNS/IP validation alone cannot prevent DNS
  rebinding; deployment egress controls and each supplier's sandbox contract
  remain required.
- **Withdrawals:** the request RPC atomically debits the wallet; rejection
  reverses it once, and marking paid requires a transfer reference. There is no
  request idempotency key, so transport retries or repeated submissions can
  create multiple pending withdrawal requests (bounded to three) and duplicate
  payout work. This is not a ledger double-credit, but it is an operational
  financial risk.
- **Secrets:** the checked-in `.env.example` contains placeholders only. No
  local `.env` file appeared in the root inventory. Secret values were not
  printed. Provider secret references resolve to server environment variables.
- **Customer data exposure:** Merchant order results are restricted to the
  key owner's orders; code reads are owner-scoped by RLS; deposit proofs use a
  private bucket and owner/reviewer policies. These are static findings only.
- **Responsive UI:** responsive CSS and small-screen layouts are present, and
  production compilation passed. No authenticated visual desktop/tablet/mobile
  session was available; appearance, keyboard flows and data-backed
  interactions are not certified.

## 5. Railway and environment configuration

- `railway.json`: web build `npm run build`, start `npm start`, health check
  `/api/health`. Next.js uses the default server output mode, compatible with
  `next start`.
- `railway.worker.json`: build `npm ci --include=dev`, start `npm run worker`,
  restart on failure. No worker health check is configured. Verify worker
  liveness and logs in staging; web health does not prove worker operation.
- `/api/health` is a liveness response. `/api/health/ready` tests a lightweight
  Supabase `settings` query; neither certifies migration correctness, RLS,
  financial invariants or provider connectivity.
- Required web/preflight variable **names**: `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SITE_URL`.
- Worker requires `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
  Optional worker tuning names: `WORKER_IDLE_MS`, `WORKER_LEASE_SECONDS`.
- Provider-specific names are configured through each provider's
  `secret_ref` and `webhook_secret_ref`; define the corresponding names in
  Railway's server-side variables. No secret values belong in this document
  or in `NEXT_PUBLIC_*`.
- Railway service creation, variables, health checks and actual worker
  execution were not verified. No deployment was performed.

## 6. Exact safe staging validation sequence

1. Create a separate disposable Supabase staging project. Do not point the
   app, SQL editor, CLI or tests at production or an unknown database. Enable
   the required Supabase Auth and Storage services.
2. Record the staging database's applied migration history and back up that
   staging database. Review every existing schema change against files
   `000`-`021`. `000_base_schema.sql` is for a fresh database only; never rerun
   it over an existing installation. Apply only missing migrations, in
   numeric order, with review after each file. Do not skip a failed migration
   or assume the repository verifier tracks database state.
3. On a new disposable database only, apply
   `supabase/000_base_schema.sql`, then
   `supabase/001_full_migration.sql` through
   `supabase/021_legacy_rpc_security_hardening.sql` in numeric order. Review
   the SQL editor result for every migration. Some files are not wrapped in an
   explicit transaction; do not assume whole-file rollback on failure. For an
   existing staging project, apply only migrations absent from its verified
   migration history; never rerun `000`.
4. Confirm the new migration's ACL results and reconcile balances with ledger
   entries; inspect duplicate/reference keys before exercising financial
   tests. Do not proceed if migration 021 fails or any unexpected grant
   remains.
5. Execute the eight scripts in `supabase/tests/` only against that known
   staging database: `013_rbac_privilege_escalation_guard.sql`,
   `014_merchant_api_quota.sql`, `015_financial_integrity.sql`,
   `016_provider_payment_methods.sql`, `018_favorites.sql`,
   `019_financial_operations.sql`, `020_stock_code_fulfillment.sql`, and
   `021_legacy_rpc_security.sql`. For test 021, provide an active `is_admin`
   profile, two active ordinary non-frozen profiles, one ordinary VIP-1 profile
   with at least USD 10, an empty provider queue, and a paused provider worker.
   It creates fixtures inside a transaction and rolls them back. Provide the
   other fixtures explicitly documented inside tests 013 and 014. Run the
   multi-session races above separately; the SQL scripts do not prove
   concurrency or real JWT/RLS isolation.
   From PowerShell at the project root, after confirming the variable points
   only to the disposable staging database, the migration and regression test
   can be invoked separately as follows:

   ```powershell
   psql "$env:STAGING_DATABASE_URL" -X -v ON_ERROR_STOP=1 -f ".\supabase\021_legacy_rpc_security_hardening.sql"
   psql "$env:STAGING_DATABASE_URL" -X -v ON_ERROR_STOP=1 -f ".\supabase\tests\021_legacy_rpc_security.sql"
   ```

   Do not run these commands against production or an unknown database. For an
   existing staging project, run only the migration files confirmed missing
   from its migration history, in numeric order; do not rerun `000`.
6. On staging only, exercise concurrent same-key checkouts, concurrent wallet
   debit/deposit/refund/rejection, duplicate webhook deliveries, provider
   timeout/manual review/requeue, stock shortage and simultaneous code
   reservation, owner-vs-other-user code reads, merchant quota boundaries and
   revocation. Verify every balance against the immutable ledger and retain
   query/log evidence.
7. Test each real payment/provider sandbox and withdrawal transfer procedure.
   No provider/payment credentials or external decisions were available here.

The audit did not execute any step above. This sequence is not production
migration approval.

## 7. Release gate

**Locally verified:** see the rerun command/result table above. Repository
checks do not execute SQL or validate database ACLs.

**Not externally verified:** clean `npm ci`; PostgreSQL migration execution;
database migration history; SQL/RLS behavior; concurrent financial behavior;
ledger reconciliation; actual Supabase Auth/Storage/MFA; authenticated visual
journeys; Railway web/worker configuration; provider/payment sandboxes; real
withdrawal transfers; backups, restore and rollback.

**Gate:** migration 021 is source-remediated but not database-verified. Apply
it only to a known disposable/staging database after comparing migration
history, then execute test 021 and the complete staging matrix. Do not consider
production until SQL/RLS/concurrency validation, external provider/payment
tests, deployment configuration and operational rollback/backup rehearsal
pass.
