# TAIM STORE — Phase 13 security hardening report

## Delivered

1. Added `supabase/013_rbac_privilege_escalation_guard.sql`.
   - A `SECURITY DEFINER` trigger with fixed `search_path` protects `user_roles` against direct REST/table writes that try to assign `super_admin`; direct DML grants are also revoked from authenticated users so role changes go through the audited RPC.
   - Prevents role assignment changes on root `is_admin` profiles and accounts that already carry `super_admin`.
   - Covers INSERT, UPDATE and DELETE, including changing the target user on UPDATE.
   - Re-declares the guarded `admin_assign_role` RPC and retains authenticated-only execution.
   - Additive: does not delete or rewrite existing role assignments.
2. Added `supabase/tests/013_rbac_privilege_escalation_guard.sql`, a rollback-only staging test for direct INSERT and UPDATE escalation paths. It requires one root admin and one ordinary profile to run all assertions.
3. Added provider URL validation in `workers/provider-url.mjs` and applied it in the generic HTTP worker adapter.
   - Requires HTTPS, rejects URL credentials/query/fragment, local/internal hostnames, IP literals and non-FQDN hosts.
   - Admin create/update and connection-test actions apply equivalent validation.
   - Custom provider headers reject credential/host/cookie/content-length override headers and CR/LF values.
4. Added browser security headers in `next.config.mjs` (nosniff, frame denial, strict referrer policy, restricted permissions, HSTS and basic CSP directives).
5. Added `.github/workflows/ci.yml` for Node 20: clean install, worker syntax checks, tests, TypeScript, lint and Next.js build.
6. Added `npm test` and `npm run check:worker` scripts.

## Local verification

- `npm run check:worker`: passed.
- `npm test`: 13 passed, 0 failed.
- TypeScript/TSX syntax parse: 84 files, 0 syntax diagnostics.
- `npm ci --ignore-scripts --no-audit --no-fund`: timed out in this workspace.
- `tsc --noEmit`: blocked by incomplete ambient type packages (`cookie`, `json5`, `node`, `react`, `react-dom`).
- Next.js lint/build: not verified locally because dependencies were not installed successfully.
- ZIP integrity: verified after packaging.

## Not executed / residual risks

- Migration 013 and its SQL test have not been executed against PostgreSQL/Supabase. Apply to a disposable staging project first and inspect the resulting trigger/policies.
- GitHub Actions has been authored but has not run in the user's repository; clean CI results are pending.
- Provider hostname validation cannot by itself defeat DNS rebinding or a public hostname resolving to a private address. Enforce outbound egress restrictions at the hosting/network layer and allow only approved provider endpoints.
- No production Supabase, Railway or GitHub settings were changed. No provider credentials or real secrets were added.
