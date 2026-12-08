# TAIM STORE — Phase 11 implementation report

## Delivered
- Added `supabase/012_storage_catalog_security.sql` for the public catalog image bucket and permission-gated staff upload/delete policies.
- Added owner-only deletion for `deposit-proofs` objects. This fixes cleanup of a proof file when the corresponding deposit RPC fails; users cannot delete another user's proof.
- Added `uploadProductImage` server action. It checks `products.manage`, product existence, file size (5 MB), MIME type and file signature (JPEG/PNG/WEBP), then uploads to a random object path and stores the public URL on the product row.
- Added an image upload control to each existing product in `/admin/products`.

## Verification
- Existing provider suite remains 8/8 passing.
- Worker JavaScript syntax checks pass.
- TypeScript/TSX syntax transpilation covers 81 files with zero syntax diagnostics.
- Migration 012 and Storage policies have not been executed against Supabase; verify on staging before production.

## Limitations
- The bucket is intentionally public for storefront product imagery. Never upload private documents or customer proofs to `product-images`.
- Product image replacement leaves the old public object in storage to avoid breaking any existing reference; periodic orphan cleanup is not implemented.
- Supabase Storage policy behavior and actual image rendering require staging verification.
- Full Next.js build remains blocked because the current local dependency tree does not contain the `next` executable and complete type packages.
