# TAIM STORE — Cloudflare Workers deployment

This repository is configured to build the existing Next.js 15 application with the OpenNext Cloudflare adapter. The Worker name and the OpenNext self-reference binding are deliberately identical: `taim-store-next`. This prevents the previous `WORKER_SELF_REFERENCE` target-name mismatch.

## Build and preview

Use Node.js 22 or newer:

```bash
npm ci
npm run cf:install
npm run cf:build
npx wrangler dev
```

The adapter's build command invokes the normal Next.js build and then produces `.open-next/worker.js` and `.open-next/assets`. Do not replace the regular `build` script: it remains the Next.js build used by the existing CI and rollback deployment.

## Required build secrets

The GitHub Actions Cloudflare workflows expect these repository Actions secrets:

- `CLOUDFLARE_API_TOKEN` — Workers Scripts: Edit permission for the target account.
- `CLOUDFLARE_ACCOUNT_ID` — target Cloudflare account ID.
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SITE_URL` — set to `https://taim-store.me` after the custom domain is attached.

The first two are deployment credentials; the Supabase values are application configuration. Never commit their values to Git.

## Runtime secrets

Before switching production traffic, configure the same runtime values under **Workers & Pages → taim-store-next → Settings → Variables and Secrets**. At minimum add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `SITE_URL`. Add `TELEGRAM_BOT_TOKEN` if Telegram notifications are enabled. Add every provider credential whose environment-variable name is referenced by a provider's `secret_ref`. Keep service-role and provider credentials as encrypted secrets, not plain vars.

## Provider execution is a separate migration item

The existing `workers/provider-worker.mjs` is a long-running Node.js polling process. It claims Supabase jobs, submits and polls supplier orders, recovers stale jobs, and sends Telegram notifications. It is **not** the Next.js Worker and cannot be considered migrated by deploying the storefront alone. Keep the existing worker running until an equivalent Cloudflare scheduled worker/queue implementation has been ported and tested end-to-end. Do not disable the current worker as part of the storefront deployment.

## Production cutover checklist

1. Run the Cloudflare build/verification workflow successfully.
2. Deploy the Worker and confirm its `workers.dev` URL responds.
3. Configure runtime secrets and test `/api/health`, `/api/health/ready`, home, sign-in, admin access, uploads, wallet/deposit, and order creation.
4. Test at least one real provider order and its status polling while the existing provider worker is still running; prevent duplicate workers from claiming the same jobs.
5. Attach `taim-store.me` as a Worker Custom Domain only after the above checks pass, then run the production smoke checks again.
6. Only after the Cloudflare storefront and provider processing are confirmed should Railway be retired. Supabase remains the existing database/auth/storage service; no database reset or migration is part of this deployment.

The manual deploy workflow does not change DNS or Supabase settings.
