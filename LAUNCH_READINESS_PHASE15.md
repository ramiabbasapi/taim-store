# TAIM STORE — Phase 15 launch-readiness pack

This phase adds operational preflight and public smoke-check scripts plus an explicit staged launch/rollback runbook. It does not claim that third-party services are configured or that financial flows have passed production verification.

## New files
- `scripts/preflight.mjs`: checks required environment variables and production HTTPS URL shape.
- `scripts/smoke.mjs`: checks health, homepage and unauthenticated Merchant API rejection against a deployed HTTPS host.
- `.eslintrc.json`: explicit Next.js/TypeScript ESLint configuration.

## Updated
- `package.json`: `lint`, `preflight`, and `smoke:production` scripts.
- `.github/workflows/ci.yml`: preflight added to CI.
- `README.md`: production deployment sequence, mandatory staging test matrix, known blockers and rollback principles.

## Verification performed in this workspace
- Source package and previous archive inspected.
- `npm ci --no-audit --no-fund` attempted but timed out; `next` and `tsc` executables are consequently absent.
- The test and build pipeline could not be truthfully reported as passing in this environment.
- No production database, Railway project, payment provider, OAuth provider or supplier credentials were accessed or changed.

## Release decision
**Not certified for real-money production launch yet.** The runbook and scripts make launch gates explicit, but successful CI, staging SQL/RLS validation, real auth/email setup, provider sandbox tests, financial reconciliation and backup/restore rehearsal remain mandatory.
