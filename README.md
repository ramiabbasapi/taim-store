# TAIM STORE

متجر رقمي مبني على **Next.js 15 + TypeScript + Supabase + Tailwind CSS**، ومهيأ للنشر على Railway.

> هذه النسخة استمرار للمشروع الموجود. لا تُعدّ هذه الحزمة إعلاناً عن اكتمال جميع أنظمة المتجر أو عن اتصالها بخدمات خارجية.

## المتطلبات

- Node.js 20 أو أحدث
- مشروع Supabase (PostgreSQL + Auth + Storage)
- حساب Railway للنشر

## التشغيل المحلي

1. انسخ `.env.example` إلى `.env.local` واملأ متغيرات Supabase.
2. ثبّت الحزم: `npm ci`
3. شغّل: `npm run dev`
4. افتح `http://localhost:3000`.

## إعداد قاعدة البيانات

**حزمة التثبيت الكاملة:** توجد نسخة مجمعة من جميع migrations للمشروع في [`supabase/bundles/`](supabase/bundles/README.md) على ثلاثة أجزاء، وتُستخدم فقط لإنشاء قاعدة Supabase جديدة وفارغة. أما القاعدة القائمة فتُحدّث بتطبيق الملفات المرقمة الناقصة فقط بعد مراجعة سجل migrations والنسخة الاحتياطية.

للقاعدة الجديدة، شغّل ملفات SQL بالترتيب التالي من Supabase SQL Editor:

1. `supabase/000_base_schema.sql`
2. `supabase/001_full_migration.sql`
3. `supabase/002_orders_v2.sql`
4. `supabase/003_provider_queue.sql`
5. `supabase/004_provider_execution.sql`
6. `supabase/005_provider_admin_logs.sql`
7. `supabase/006_currency_vip.sql`
8. `supabase/007_atomic_checkout_currency.sql`
9. `supabase/008_wallet_deposits_ledger.sql`
10. `supabase/009_vip_support_notifications.sql`
11. `supabase/010_admin_catalog_users.sql`
12. `supabase/011_admin_operations.sql`
13. `supabase/012_storage_catalog_security.sql`
14. `supabase/013_rbac_privilege_escalation_guard.sql`
15. `supabase/014_merchant_api.sql`
16. `supabase/015_financial_integrity_hardening.sql`
17. `supabase/016_provider_payment_methods.sql`
18. `supabase/017_store_images.sql` (اختياري: صور الأقسام ووسائل الإيداع للواجهة الجديدة)
19. `supabase/018_favorites.sql` (المفضلة؛ بدونه يعمل المتجر لكن القلب لا يحفظ)
20. `supabase/019_financial_operations_repair.sql` (إصلاحات تشغيلية مالية؛ راجع القسم أدناه)
21. `supabase/020_stock_code_fulfillment_and_refund_guard.sql` (حماية الاسترداد وتنفيذ الأكواد الرقمية؛ راجع القسم أدناه)
22. `supabase/021_legacy_rpc_security_hardening.sql` (إلغاء صلاحيات RPC القديمة وحماية سجل المزودين؛ راجع القسم أدناه)
23. `supabase/022_dynamic_checkout_recipient.sql` (حفظ حقول المستلم الديناميكية مع الطلب؛ راجع القسم أدناه)
24. `supabase/023_explicit_purchase_models.sql` (تعريف نموذج الشراء لكل منتج وإعدادات الباقات؛ راجع القسم أدناه)
25. `supabase/024_provider_status_polling.sql` (فحص حالة الطلبات المقبولة من المزود حتى اكتمالها؛ راجع القسم أدناه)
26. `supabase/025_banner_duration_control.sql` (تحديد مدة عرض كل شريحة من لوحة الإدارة؛ راجع القسم أدناه)
27. `supabase/026_provider_catalog_audit.sql` (تسجيل عمليات استيراد كتالوج المزودين بصلاحيات محددة؛ راجع القسم أدناه)

إذا كان `000_base_schema.sql` قد طُبّق سابقاً، لا تعِد تشغيله لأنه ملف تأسيسي وليس Migration قابلاً لإعادة التشغيل. طبّق فقط ملفات الترحيل التي لم تُطبّق بعد، مع نسخة احتياطية ومراجعة سجل migrations أولاً. بعد تجهيز Auth وتأكيد البريد، اتبع `ADMIN_ACCOUNT_SETUP.md` لتفعيل أول مدير عبر SQL Editor؛ لا يوجد حساب أدمن افتراضي.

### تنبيه حول طابور المزودين

`003_provider_queue.sql` يضيف طابوراً دائماً، وقفل مهام، وآليات claim/complete/fail محمية بدور `service_role`. أضيف في الجولة التالية Worker منفصل وAdapter HTTP عام محدود؛ ما زال هذا **ليس تكاملاً جاهزاً مع أي مزود بعينه**، ويجب مطابقة إعداداته لوثائق المزود واختباره في sandbox. لا تُفعّل منتجات API في الإنتاج قبل إضافة واختبار ذلك الـAdapter. نتيجة timeout أو استجابة مبهمة تُحوّل إلى `manual_review` ولا يعاد إرسالها تلقائياً.

## Railway

- Web service: أمر البناء `npm run build` وأمر التشغيل `npm start`.
- Health check: `/api/health`.
- أضف متغيرات `.env.example` في Railway Variables.
- اضبط `SITE_URL` على رابط النطاق النهائي.
- لا تضع `SUPABASE_SERVICE_ROLE_KEY` أو مفاتيح المزودين في متغيرات `NEXT_PUBLIC_*`.
- ملف `railway.json` يهيئ خدمة الويب، و`railway.worker.json` يهيئ خدمة Worker مستقلة عند اختيار ملف الإعداد لها في Railway.

## Supabase Auth

راجع `supabase/AUTH_SETUP.md` لإعداد Site URL وقوالب البريد وإعدادات إعادة التوجيه. Google OAuth يحتاج إعداد OAuth Client لدى Google وربطه في Supabase Auth؛ لم يتم اختبار إعداد حقيقي ضمن هذه المراجعة.

## الوضع الحالي للميزات

يشمل التطبيق الحالي واجهات العميل والإدارة، Checkout ذرياً عبر `place_order_v4` مع حفظ حقول المستلم، مع `place_order_v3` كمسار توافق فقط للطلبات التي لا تحتوي حقولاً إضافية، تدفقات المحفظة والإيداع اليدوي والسحب، مسارات الإدارة المقيدة بالصلاحيات، مخزون الأكواد الرقمية، وطابور المزودين. الأقسام المرحلية أدناه تحتفظ ببعض ملاحظات التطوير التاريخية؛ لا تعتمد الادعاءات القديمة عن الميزات أو RPCs باعتبارها وصفاً للحالة الحالية.

القيود الخارجية والتحقق المتبقي موثقان في `COMPLETION_STATUS.md` و`FINAL_PRE_PRODUCTION_AUDIT.md`. لم تُنفذ migrations أو اختبارات SQL على PostgreSQL في هذا التدقيق، لذلك لا تعدّ واجهة أو دالة RPC دليلاً على نجاح RLS أو سلامة التشغيل الفعلية.

## Background Provider Worker (مرحلة التنفيذ الأولية)

تمت إضافة عامل منفصل في `workers/provider-worker.mjs` ومحول HTTP عام في `workers/provider-adapter.mjs`. تشغيله محلياً:

```bash
npm run worker
```

وفي Railway أنشئ خدمة ثانية من نفس المستودع، وحدد Start Command إلى `npm run worker`. لا تغيّر إعداد خدمة الويب؛ العامل عملية مستقلة. أضف إلى خدمتي Railway متغيرات `NEXT_PUBLIC_SUPABASE_URL` و`SUPABASE_SERVICE_ROLE_KEY`، وإلى العامل أيضاً `WORKER_IDLE_MS` و`WORKER_LEASE_SECONDS` عند الحاجة.

### إعداد مزود generic_http

- `providers.adapter_code`: `generic_http`.
- `providers.base_url`: عنوان HTTPS الأساسي للمزود.
- `providers.auth_type`: `none` أو `bearer` أو `api_key_header` أو `basic`.
- `providers.secret_ref`: اسم متغير البيئة الذي يحتوي السر، وليس قيمة السر. مثال `TAIM_PROVIDER_ACME_TOKEN`.
- `providers.request_config`: كائن JSON يحتوي `order_endpoint` (مسار يبدأ بـ `/`)، و`method` (`GET` أو `POST` أو `PUT`)، و`timeout_ms`، و`field_map`، ويمكنه احتواء `idempotency_header`. وللطلبات غير المتزامنة يمكن ضبط `poll_endpoint` و`poll_field_map` و`poll_status_path` وقوائم `poll_success_values` و`poll_failure_values` و`poll_pending_values` و`poll_delay_seconds`.
- `providers.response_config`: كائن JSON منفصل يحتوي `status_path` و`external_id_path` و`success_values` و`require_success_status`؛ عامل التنفيذ يقرأ هذا الحقل مباشرة.
- `providers.headers_config`: ترويسات إضافية ثابتة غير سرية. لا تضع Authorization أو أسراراً أو API Keys هنا؛ المصادقة تتم من متغيرات الخادم.
- `products.provider_field_map`: يربط اسم الحقل الخارجي بمسار المصدر. `products.required_fields` و`products.optional_fields` يدعمان التحقق من الحقول والأنواع والأنماط والقيم الافتراضية. المسارات المتاحة: `order.id`, `order.order_no`, `order.target`, `order.qty`, `order.recipient.*`, `product.id`, `product.sku`, `product.name`, `provider_product.sku`, `provider_product.id`.
- `products.provider_product_id`: ربط اختياري بسجل `provider_products` لاستعمال SKU الخارجي. صفحة `/admin/mapping` تتيح تعريف `required_fields` و`optional_fields` لكل منتج.

استيراد الكتالوج العام: اضبط `request_config.catalog_endpoint` كمسار GET نسبي، و`catalog_products_path` لمسار مصفوفة المنتجات (الافتراضي `data.products`)، و`catalog_mapping` لمسارات `id/name/price/currency/active`. يمكن تحديد `catalog_metadata_paths` لحفظ حقول موثقة إضافية في `raw_meta`. ثم استخدم زر «استيراد / تحديث الكتالوج» من لوحة المزودين. لا يتم تعطيل خدمات قديمة تلقائياً عند غيابها عن استجابة جديدة.

مثال `request_config`:

```json
{
  "order_endpoint": "/v1/orders",
  "method": "POST",
  "timeout_ms": 20000,
  "field_map": {"player_id": "order.target", "quantity": "order.qty", "service": "provider_product.sku"},
  "idempotency_header": "Idempotency-Key"
}
```

ومثال `response_config`:

```json
{
  "status_path": "status",
  "external_id_path": "data.order_id",
  "success_values": ["success", "completed"]
}
```

لا يرسل العامل طلباً ثانياً احتياطياً عند timeout أو نتيجة غير مؤكدة؛ ينقل المهمة إلى `manual_review`. كما ينقل المهمة المنتهية بمهلة العامل إلى المراجعة اليدوية. إعادة إدراجها تتطلب تحققاً بشرياً من حالة الطلب لدى المزود وملاحظة إدارية عبر `admin_requeue_provider_job`.

**القيود الحالية:** عامل تنفيذ الطلبات لا يدعم OAuth2 أو HMAC لطلبات الشراء ولا polling أو Webhooks خاصة بحالة طلب الخدمة. لا تضف مزوداً حقيقياً قبل مطابقة إعداداته مع وثائقه واختبارها في sandbox. لوحة إدارة المزودين وربط المنتجات متوفرة في المسارات الإدارية.

اختبارات المحول المحلية:

```bash
npm run test:providers
```

## إدارة مزودي API (Phase 4)

بعد تطبيق migrations بالترتيب حتى `005_provider_admin_logs.sql`، يستطيع المستخدم الذي يملك الصلاحية `providers.manage` فتح `/admin/providers` لإضافة المزودين وتعديل إعداداتهم وتفعيلهم أو تعطيلهم واختبار اتصالهم.

- لا تُدخل API Key أو Token داخل حقول لوحة الإدارة. أدخل اسم متغير البيئة فقط، مثل `PROVIDER_X_API_KEY`، ثم أضف قيمته في Railway ضمن Variables لخدمة الويب والعامل كلٌ على حدة. لبوابات الدفع أضف أيضاً متغير Webhook secret في خدمة الويب.
- `health_endpoint` يجب أن يكون مساراً نسبياً مثل `/health`. اختبار الاتصال يستخدم GET ولا يرسل طلب شراء.
- `request_config.order_endpoint` مسار نسبي لطلب الشراء. `field_map` يربط أسماء حقول API بمسارات بيانات الطلب، مثال: `{ "user_id": "order.target", "quantity": "order.qty" }`.
- `response_config` هو إعداد مستقل فعّال؛ استخدم `status_path` و`external_id_path` و`success_values` كما هو موضح أعلاه.
- أنواع المصادقة المنفذة في `generic_http`: `none`, `bearer`, `api_key_header`, `basic`. HMAC وOAuth2 غير منفذين في هذا المحول ولا ينبغي اختيارها لمزود إنتاجي.
- الاختبار لا يثبت صحة دورة الشراء أو Mapping؛ يجب إجراء اختبار تكامل مضبوط في Sandbox لدى المزود قبل تفعيل منتجات Live.

### Migration 005

`supabase/005_provider_admin_logs.sql` يستبدل سياسة مزودي API القديمة التي كانت تقصر الإدارة على `is_admin` ليعتمد نظام الصلاحيات الموجود `providers.manage`، ويضيف صلاحية إدراج سجلات اختبار الاتصال للمستخدمين المخولين فقط. اقرأ migration وطبقه على staging بعد نسخة احتياطية قبل الإنتاج.

### ربط المنتجات بخدمات المزودين

صفحة `/admin/mapping` تعرض حتى 200 منتج داخلي و1000 خدمة مزود مستوردة/مسجلة، وتسمح بربط المنتج بالمزود والخدمة الخارجية وتحرير `provider_field_map` و`required_fields` و`optional_fields`. يلزم امتلاك الصلاحيتين `products.manage` و`providers.manage`. لا يوجد حتى الآن مستورد كتالوج عام؛ تُدار سجلات `provider_products` حالياً عبر قاعدة البيانات/الأدوات الإدارية المتاحة إلى أن يكتمل Adapter الاستيراد الخاص بكل مزود.


## العملات وVIP (Phase 5)

أضيفت Migration تراكمية `006_currency_vip.sql` لإعدادات USD وSYP وسجل أسعار الصرف ومستويات VIP 1–6. الدولار هو الأساس في تسعير المنتج، وتُسجل أسعار الصرف كسجل تاريخي مستقل. يتضمن التحديث:
- إدارة تفعيل العملات وتعيين العملة الافتراضية من `/admin/pricing`.
- تسجيل سعر صرف USD/SYP مع سجل تغييرات غير قابل للاستبدال.
- إعداد نسبة الخصم وشرط الإنفاق لكل مستوى VIP.
- حصر VIP 6 على الحسابات التي تحمل `profiles.is_wholesale = true`.
- دالة `quote_product_price` لحساب عرض سعر من جهة الخادم مع مراعاة استثناءات المنتجات.

**ملاحظة تاريخية:** عند كتابة هذه المرحلة لم يكن Checkout يطبق إعدادات العملات وVIP. أضافت Migration 007 لاحقاً Checkout ذرياً عبر `place_order_v3`، وتضيف Migration 009 ترقية VIP التلقائية والإدارة اليدوية. `quote_product_price` ما زالت دالة عرض وليست بديلاً عن إعادة التحقق الذري عند الشراء. لا تغيّر أرصدة المستخدمين أو أسعار الطلبات القديمة بناءً على سعر الصرف الحالي؛ تحقق من اللقطات المسجلة بالطلب.

لتفعيل شاشة العملات وVIP، طبّق `006_currency_vip.sql` بعد migrations السابقة. يجب أخذ نسخة احتياطية ومراجعة migrations المطبقة أولاً؛ لا تعِد تشغيل ملفات التأسيس على قاعدة قائمة.

## Phase 6 — Atomic checkout, currency and VIP snapshots

Apply `supabase/007_atomic_checkout_currency.sql` after migrations `000` through `006`.
This migration is additive and introduces `place_order_v3`. Migration 021 later
revokes direct execution of the obsolete `place_order` and `place_order_v2`
compatibility RPCs; current storefront checkout uses `place_order_v3`.

- Checkout now accepts only `USD` or `SYP` as a display/quote currency.
- Product/variant base price, VIP discount, enabled currency and the latest exchange
  rate are recalculated inside the database transaction.
- The customer's existing wallet balance and ledger remain denominated in USD.
  Selecting SYP changes the order's displayed amount; it does not change the wallet
  denomination or make the customer pay a different amount.
- The order stores the selected currency, exchange-rate snapshot, VIP level,
  discount percentage, base USD amount, final USD charge and local display amount.
- The wallet row is locked before checking idempotency and balance. A duplicate
  idempotency key returns the existing order without another debit.
- The account order history displays the saved currency/rate/VIP snapshots.

Before production use, apply the migration to a staging Supabase project and test
concurrent duplicate submissions, insufficient balance, VIP exclusions, VIP 6
wholesale eligibility, disabled currencies and exchange-rate changes. Existing
orders are not repriced. Automatic VIP progression and manual override were added later in migration
009. Wallet balances remain USD-denominated; currency conversion is a saved
quote/display snapshot and does not change the wallet denomination.


## Phase 7 — Manual wallet deposits

Migration `supabase/008_wallet_deposits_ledger.sql` adds an auditable manual-deposit flow while preserving existing wallet balances and historical top-ups. Apply migrations 000–008 in order to a **staging Supabase project first**. Do not apply to production before backup and review.

- Customer deposits are submitted from `/account/wallet` with method, settlement currency, transaction reference, and private proof upload (JPG/PNG/WEBP/PDF, max 5 MB).
- Proof files are stored in the private `deposit-proofs` bucket under the authenticated user's UUID folder.
- هذا القسم يوثق تدفق الإيداع اليدوي الأصلي. أضافت Migration 016 تدفق API منفصلاً لإنشاء رابط دفع وتسوية الإيداع فقط بعد Webhook HMAC-SHA256 صحيح؛ راجع `PROVIDER_INTEGRATION_GUIDE.md`.
- SYP deposits are converted to USD using the latest exchange rate at submission; the rate and USD credit are snapshotted on the top-up record. USD deposits credit USD 1:1.
- Admins with `payments.review` can review `/admin/deposits`. Approval locks the top-up and user wallet, updates balance, writes one immutable ledger entry with an idempotency key, and creates a notification in one database transaction. Repeated reviews are rejected. The separate API deposit path uses `complete_automatic_topup` only through the service-role webhook route.
- Admin navigation exposes the review page only to users with the database permission.

Storage and RPC behavior requires applying the migration. No live Supabase project was connected or modified during development.

## Phase 8 — VIP lifecycle, support and notifications

Apply `supabase/009_vip_support_notifications.sql` **after** migrations `000` through `008` in a staging Supabase project first. This migration is additive and does not drop or truncate existing business data.

### New application routes

- `/account/support` — create a support ticket and list the signed-in user's tickets.
- `/account/support/[id]` — customer-visible conversation (internal staff notes are excluded).
- `/account/notifications` — view notifications and mark an owned notification as read.
- `/admin/support` and `/admin/support/[id]` — staff ticket queue, replies, internal notes, status, priority and assignee management.
- `/admin/vip` — manually set a customer's VIP level or clear the manual override to resume automatic progression.

### VIP rules

Automatic VIP progression is calculated from orders in `done` or `completed` status only, using the USD final amount snapshot (falling back to the legacy order price). Automatic progression is upward-only and does not grant VIP 6. VIP 6 must be assigned manually and requires the wholesale flag. A manual VIP override pauses automatic changes until an administrator clears it.

### Support security

Ticket creation and replies go through validated Postgres RPCs. Ticket reads remain subject to the existing RLS policies. Internal notes are staff-only. Customers can only attach an order ID that belongs to their own account. The application currently supports text conversation; attachment upload is not implemented in this phase.

### Notifications

The new notification page reads the existing `notifications` table. Mark-as-read is scoped to the current user's own notification; global announcements are not mutated by a single user's read action.

### Pricing RPC compatibility fix

Migration 009 also defines `admin_set_currency`, which the existing `/admin/pricing` server action already calls. This closes a missing database function in the earlier currency UI path.


## Phase 9 — Admin dashboard, catalog, CMS and user controls

Apply `supabase/010_admin_catalog_users.sql` after migrations 000–009 on a staging database first. This migration adds optional product image/short-description fields, indexes, and a server-checked RPC for user freeze/ban operations. It does not delete or rewrite existing catalog rows.

New admin routes:
- `/admin/dashboard` — live counts for users, products, orders, pending orders, deposits and open support tickets. The displayed completed-order total is a simple gross order-value indicator, not net revenue/profit.
- `/admin/users` — searchable user directory (latest 100 records) and RPC-backed freeze/ban controls. Super-admin profiles and self-targeting are protected.
- `/admin/products` — add/edit products and archive them without deleting order references.
- `/admin/categories` — manage main/subcategories and disable rather than delete.
- `/admin/banners` — create/edit homepage banners using HTTPS image URLs.

All pages call `requirePermission` on the server and rely on existing RLS policies for products/categories/banners. The new user-state operation is enforced again in `admin_set_user_state` inside PostgreSQL and written to `admin_log`. No production Supabase or Railway service was accessed.

Verification limitations at Phase 9: a full `npm ci`, TypeScript check, Next.js build and real PostgreSQL/RLS integration test must still be run in the deployment/staging environment. Product image upload was subsequently added in Phase 11; this Phase 9 limitation is historical.

## Phase 10 — Roles, withdrawals, settings, audit logs and refunds

Apply `supabase/011_admin_operations.sql` only after migrations 000–010, first in a staging Supabase project. The migration is additive, adds permission-based settings/admin-log policies, and installs a guarded role-assignment RPC. The `super_admin` role is protected; the `roles.manage` permission cannot be delegated through the role editor.

New admin routes:
- `/admin/roles` — assign/remove non-super-admin roles and manage role permissions.
- `/admin/withdrawals` — review pending withdrawals. Marking a request rejected uses the existing database function to credit the wallet back and append the compensating ledger entry. Marking it paid records the review state; it does not initiate a bank transfer.
- `/admin/settings` — edit public store identity, theme, SEO and contact settings. Do not store API keys, passwords, or provider secrets here.
- `/admin/logs` — read admin, system and provider log summaries.
- `/admin/orders` — refund eligible orders through the existing `refund_order` database function. Completed orders cannot be refunded by this action.

The new role editor and all write actions re-check permissions server-side and/or inside PostgreSQL. No direct balance edits are exposed. The migration has not been run against a live or staging database in this workspace; test it against a disposable/staging project and review RLS before production rollout.


## Phase 11 — Product image storage and storage policy hardening

Apply `supabase/012_storage_catalog_security.sql` after migrations 000–011 in staging. It creates a public read-only catalog image bucket with permission-gated upload/delete for staff, and adds owner-only deletion for a customer's own deposit proof so failed deposit submissions can clean up their upload. Product images are limited to JPG/PNG/WEBP and 5 MB. Uploading an image requires `products.manage`; the app verifies the file signature before upload and binds the resulting public URL to the selected product.

## Phase 12 — Google OAuth and TOTP account security

- Login now offers Google OAuth through Supabase Auth. Before enabling it, configure the Google provider in Supabase Auth, add the Google OAuth client ID/secret in the Supabase dashboard, and allow `https://YOUR_DOMAIN/auth/callback` (plus the local development callback) in the Supabase redirect URL list. No OAuth secrets belong in this repository.
- `/account/security` supports TOTP enrollment with an authenticator app, QR/manual secret setup, verification, and removal of enrolled factors.
- If a staff account has a verified TOTP factor, `requirePermission` requires an `aal2` session for protected admin pages and server actions. This does not force every user to enroll; administrators must enroll before relying on this protection.
- Supabase Auth owns factor storage and challenge verification. Recovery-code UX and mandatory MFA enrollment policy are not implemented by this app; configure organization policy separately and test factor recovery before production rollout.

## Phase 13 — RBAC and provider outbound hardening

Apply `supabase/013_rbac_privilege_escalation_guard.sql` after migrations 000–012, first on staging. It adds a database trigger that blocks direct `user_roles` INSERT/UPDATE/DELETE paths from assigning `super_admin` or changing role assignments on root-admin accounts. This closes the direct-table path that the earlier role-assignment UI/RPC restrictions alone did not close. The migration does not remove existing role assignments. A rollback-only staging test is provided at `supabase/tests/013_rbac_privilege_escalation_guard.sql`.

Provider base URLs now reject non-HTTPS URLs, URL credentials/query/fragments, local/internal hostnames and IP literals. The worker applies the same outbound URL guard before sending an order. This is defense in depth, not a complete DNS-rebinding/SSRF guarantee: production deployments should additionally restrict outbound network access to the actual provider hostnames/IP ranges and review DNS changes. Do not treat an admin-entered URL as trusted merely because it uses HTTPS.

The release adds standard browser security headers and a GitHub Actions workflow (`.github/workflows/ci.yml`) to run worker syntax checks, unit tests, TypeScript, lint and Next.js build on Node 20. CI uses placeholder Supabase environment values only; they are not credentials and do not connect to a real project.


## Phase 14 — Merchant API

See `MERCHANT_API_PHASE14.md` for the scoped read-only API, key lifecycle, endpoints and migration instructions. Migration `014_merchant_api.sql` is additive and must be staging-tested before production.

---

## Production launch gate (Phase 15 readiness pack)

**Do not treat a successful deployment as proof that financial operations are safe.** Before accepting real customer funds, complete every item below against the actual Supabase project and provider sandboxes. No production credentials or external provider accounts were available during this code review, so those checks cannot be truthfully marked complete here.

### Required deployment sequence

1. Create a Supabase backup and a separate staging project. Record the currently applied migration versions.
2. Apply only missing migrations `000`–`014` in order. Never rerun `000` on an existing database. Review every SQL result and verify the service-role-only grants for privileged RPCs.
3. Set Railway web-service variables from `.env.example`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and the real HTTPS `SITE_URL`. Keep service-role and provider secrets server-only; never use `NEXT_PUBLIC_` for secrets.
4. Run `npm ci`, `npm run preflight`, `npm run check:worker`, `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` in the same Node 20+ environment used by Railway. Do not deploy if any command fails.
5. Deploy to staging first. Run `npm run smoke:production -- https://STAGING_HOST` (or `node scripts/smoke.mjs https://STAGING_HOST`) and then execute the full manual scenarios below.
6. Configure Supabase Auth Site URL and exact redirect URLs for the production domain. Test signup, confirmation, login, password reset and logout with real email delivery. Enable Google only after the OAuth client and callback URLs are configured and tested.
7. Configure Storage buckets and policies using migration 012. Test that one customer cannot read another customer's deposit proof or upload outside their own path.
8. Keep automatic deposits, real withdrawals, external merchant write operations and live provider fulfillment disabled until their provider-specific signatures, idempotency, reconciliation and sandbox tests are complete.
9. Only after staging sign-off: take a fresh production backup, apply the reviewed migrations, deploy the exact tested commit, verify health and smoke checks, then monitor logs and financial ledger entries.

### Mandatory staging test matrix

- Auth: signup/confirm/reset, session expiry, banned/frozen users, admin and non-admin access, TOTP enrollment/challenge/recovery.
- RLS: customer A cannot read or mutate customer B's profile, wallet, orders, deposits, withdrawals, tickets, notifications or files.
- Checkout: sufficient/insufficient balance, disabled product, min/max quantity, duplicate idempotency key, simultaneous duplicate checkout, currency/rate snapshot, VIP discount and VIP6 eligibility.
- Ledger: every wallet mutation has one matching immutable ledger entry; replayed approvals/refunds cannot double-credit or double-debit.
- Deposits/withdrawals: proof privacy, review permissions, duplicate review, rejection path, provider reconciliation and notifications.
- Fulfillment: provider success, rejection, timeout, malformed response, duplicate callback, manual review and operator requeue. Never retry an ambiguous paid operation blindly.
- Merchant API: wrong/revoked/expired key, wrong scope, account freeze/ban, quota boundary/concurrency, cross-account order isolation and secret non-disclosure.
- Operations: Railway restart, worker restart, health check, backup restore rehearsal, alerting, log retention and incident rollback.

### Phase 18 financial integrity hardening

See `FINANCIAL_INTEGRITY_PHASE18.md` and `COMPLETION_STATUS_PHASE18.md`. Migration `015_financial_integrity_hardening.sql` adds fail-closed duplicate-ledger protection and balance snapshots for the top-up, withdrawal, and refund RPC paths. Apply it only after comparing live Supabase migration history and testing on staging.

## Known launch blockers / limits

- `scripts/preflight.mjs` validates required environment-variable shape only; it does not connect to Supabase or validate migrations, OAuth, payment credentials or RLS.
- `scripts/smoke.mjs` checks public health/home and unauthenticated Merchant API rejection only; it is not an end-to-end test.
- Merchant API remains read-only (`catalog.read`, `orders.read`). Do not enable external order creation or wallet debits until a merchant settlement model, signed webhook verification, replay protection, write-scope authorization and reconciliation are implemented and tested.
- The generic provider worker is not a certified adapter for any named supplier. A real supplier must be integrated and sandbox-tested individually.
- Automatic payment collection, payment webhooks, push notifications and real external wallet rails are not proven configured by this repository alone.
- Historical Phase 16 note: that development-container run could not complete `npm ci` within its execution window. For the latest workspace verification and current release gate, see [FINAL_PRE_PRODUCTION_AUDIT.md](./FINAL_PRE_PRODUCTION_AUDIT.md). A clean `npm ci` and live Supabase integration remain unverified in the current audit.

### Rollback principles

- Keep the previous Railway deployment available for rollback.
- Prefer additive database migrations; do not roll back by dropping tables or deleting ledger history.
- If a financial inconsistency is detected, pause checkout/provider execution first, preserve logs and ledger rows, reconcile affected transaction IDs, and use a reviewed compensating ledger entry. Never edit balances manually as a shortcut.

## Phase 16 — Production readiness probe

- `/api/health` is a liveness endpoint only. It confirms the Next.js process responds.
- `/api/health/ready` performs a lightweight server-side Supabase query using the service role client and returns HTTP 503 when configuration/database access is unavailable. It never returns credentials or raw database errors.
- Keep Railway's process health check on `/api/health` so a transient database outage does not cause a restart loop. Run `npm run smoke:production -- https://your-domain` after deployment; the smoke suite separately requires `/api/health/ready` to return 200.
- A passing readiness probe confirms only that the configured Supabase endpoint and `settings` table are reachable. It does not certify migrations, RLS policies, payment flows, provider delivery, backups or financial reconciliation.


## Initial administrator and provider integrations

- Follow `ADMIN_ACCOUNT_SETUP.md` to promote the first confirmed account using the one-time SQL script `scripts/bootstrap-admin.sql`. Public registration always creates a regular customer.
- Apply `supabase/016_provider_payment_methods.sql` after migrations 000–015. The migration is additive and preserves existing payment methods and top-up records.
- In Admin → Providers, configure the provider base URL, server-side secret variable names, request mapping, response mapping, idempotency support and webhook secret reference.
- For each API product, choose its provider, enter the supplier SKU (or linked provider product ID), and define its own `provider_field_map`. A product with manual fulfillment needs no provider.
- In Admin → Wallet payment methods, choose manual or API. Manual methods continue to require proof and admin approval. API methods create a checkout link and are credited only after a valid HMAC-SHA256 webhook is received at `/api/webhooks/deposits/<provider-code>`. The provider's webhook payload paths and signature header are configured per payment method.
- The generic connector supports HTTPS GET requests (mapped fields are encoded as query parameters) and JSON POST/PUT requests, with Bearer, API-Key header, or Basic authentication. It does not claim compatibility with arbitrary supplier APIs: each supplier's endpoint, field names, response paths, idempotency behavior, and webhook signature format must match the configured contract and be tested in sandbox.


## Phase 19 — admin, storefront and provider-backed wallet methods

راجع `COMPLETION_STATUS_PHASE19.md` و`PROVIDER_INTEGRATION_GUIDE.md`. لا يوجد حساب مدير افتراضي؛ أنشئ حساباً عادياً وأكّد البريد ثم نفّذ `scripts/bootstrap-admin.sql` وفق `ADMIN_ACCOUNT_SETUP.md`. أضيفت Migration 016 لربط طرق الإيداع بمزود API وتأكيدها عبر HMAC-SHA256 Webhook؛ لا تطبقها إلا بعد مقارنة سجل Supabase، وعلى Staging أولاً.

## Financial operations repair — Migration 019

`supabase/019_financial_operations_repair.sql` replaces financial/operational RPC functions without executing any migration automatically. It applies the configured deposit fee to manual and provider-backed credits; records definitive provider failures as failed orders while leaving ambiguous outcomes in manual review; permits permission-gated, audited manual-order completion and provider-job requeue after operator verification; preserves an explicit admin refund path; and requires a transfer reference before an administrator marks a withdrawal paid. The manual-completion RPC deliberately excludes provider and stock-code fulfillment.

Review the migration and compare the live migration history before applying it, then test it and `supabase/tests/019_financial_operations.sql` only against a disposable or staging database. The repository migration verifier checks file ordering and test-file presence; it does not execute SQL or inspect a live Supabase project. Do not apply it to production without a separately reviewed rollout and backup.

## Stock-code fulfillment and refund guard — Migration 020

`supabase/020_stock_code_fulfillment_and_refund_guard.sql` adds atomic delivery for `stock_codes` products: checkout locks and sells exactly the requested codes in the same transaction as the wallet debit, and insufficient stock rolls the complete transaction back. Customers can read only sold codes attached to their own orders; the `/admin/stock-codes` page imports bounded batches and shows permission-gated inventory counts. Stock-code orders are capped at 100 units.

The migration also allows refunds only for failed/rejected orders, requires a definitively failed provider job for API/provider orders, and changes provider requeue locking to serialize with refunds. Review migrations 019 and 020 together and compare the live migration history before applying either. `supabase/tests/020_stock_code_fulfillment.sql` is a static catalog/function/policy regression script; it has not been executed against PostgreSQL. Do not run these SQL files against production or an unknown database.

## Legacy RPC hardening — Migration 021

`supabase/021_legacy_rpc_security_hardening.sql` revokes obsolete legacy order, deposit and admin RPCs, disables the superseded service-role stock-code reservation entry point, restricts direct admin-log access, normalizes `SECURITY DEFINER` search paths, and adds a permission-checked provider audit RPC. Provider admin actions now use that narrow audit RPC. Review migration history and apply only missing migrations on a known disposable/staging database; do not execute migration 021 against production or an unknown database. `supabase/tests/021_legacy_rpc_security.sql` checks grants and guarded order, refund, fulfillment, ownership, and admin-log behavior, but has not been executed against PostgreSQL. See `FINAL_PRE_PRODUCTION_AUDIT.md` for exact ACL intent, validation steps and remaining release blockers.


## Explicit purchase models — Migration 023

`supabase/023_explicit_purchase_models.sql` adds `products.purchase_model` with three explicit values: `fixed_packages_with_id`, `instant_purchase`, and `manual_quantity_with_id`. Existing products are classified using stock-code fulfillment and existing variants as a conservative starting point; review each product in Admin → Products after applying the migration. The product editor now manages package/category rows with price, cost and amount fields. Removed package rows are disabled rather than deleted so historical orders are preserved. Apply and test on staging after checking migration history.

## Dynamic checkout recipient — Migration 022

`supabase/022_dynamic_checkout_recipient.sql` adds `place_order_v4`, which records validated dynamic recipient fields in `orders.recipient` in the same database transaction as the order, wallet debit and ledger entry. The storefront must apply this migration before selling products that require additional dynamic fields. If the RPC is unavailable, the application refuses the purchase when recipient fields are present; it does not silently fall back to v3 and discard those fields. Requests without extra recipient fields may still use v3 as a compatibility path. Apply this migration only after checking the live migration history and testing it on staging.


## Provider status polling — Migration 024

`supabase/024_provider_status_polling.sql` adds a bounded polling counter and the service-role-only `defer_provider_job` RPC. When a provider returns an accepted/pending status plus an external order reference and a configured `poll_endpoint`, the worker stores the reference and schedules a later status check instead of resubmitting the purchase. Polling uses `poll_field_map` to build GET query parameters and configured status values to classify completed, failed, pending or ambiguous outcomes. The default poll limit is 20; after the limit, the order moves to manual review. No provider is automatically enabled by this migration. Test provider-specific response paths and status meanings in sandbox before enabling live fulfillment.


## Banner duration control — Migration 025

`supabase/025_banner_duration_control.sql` adds a per-banner `duration_seconds` setting (2–30 seconds, default 5). Admin → Banners can configure the duration for each slide; the homepage slider applies the configured duration to that slide. Existing banners retain the five-second default. Apply this migration before deploying the updated banner editor.

### MEGA catalog mapping example

For the documented MEGA products endpoint, configure the provider with `auth_type=api_key_header`, `request_config.api_key_header=apiToken`, `catalog_endpoint=/api/fastapi/products`, `catalog_products_path=data.products`, and `catalog_mapping={"id":"id","name":"name","price":"price","currency":"currency","active":"isActive"}`. Optionally map `daynamicFields`, `minCount`, `maxCount`, `game_id`, and `gameName` through `catalog_metadata_paths`. Store the actual token only as a Railway server environment variable referenced by `secret_ref`; never commit it. This config imports the product catalog only and does not enable order fulfillment.


## Provider catalog audit — Migration 026

`supabase/026_provider_catalog_audit.sql` extends the provider audit allowlist with a narrowly validated `provider_catalog_synced` action and product count. Apply this migration before using the provider catalog import action so the audit write can complete.
