# TAIM STORE — تقرير مراجعة النسخة المرفقة

تاريخ المراجعة: 2026-12-07  
المصدر: `taim-store-phase2-design.zip`

## 1) ملخص بنية المشروع

- Next.js App Router + TypeScript + React 19 + Tailwind.
- Supabase SSR للمصادقة وقراءة البيانات، وعميل `service_role` منفصل ومحمي بـ `server-only`.
- Railway Web Service عبر `railway.json`.
- 85 مدخلاً داخل ZIP، تشمل الصفحات والمكونات و3 ملفات SQL أساسية.
- لا يوجد `003_platform_expansion.sql` أو `004_provider_queue.sql` في الأرشيف المرفق. ولا يوجد مجلد Worker أو مجلد Adapters أو صفحات إدارة.

## 2) ما هو موجود فعلياً في الواجهة

- الصفحة الرئيسية: الأقسام والبانرات والمنتجات المميزة والأحدث.
- صفحات المنتجات والقائمة والتفاصيل ونموذج إنشاء الطلب.
- تسجيل الدخول والتسجيل واستعادة/إعادة تعيين كلمة المرور ومسارات تأكيد/Callback.
- صفحات طلباتي والمحفظة.
- Header وFooter وBottomNav ومكونات واجهة عامة.
- API health endpoint.

لا توجد في هذه النسخة صفحات ظاهرة ومتكاملة لإدارة المنتجات أو الطلبات أو المستخدمين أو المزودين أو الإيداعات أو إعدادات المتجر. وجود جداول الإدارة أو الصلاحيات في SQL لا يعني وجود لوحة إدارة فعلية.

## 3) ما تحتويه قاعدة البيانات

### 000_base_schema.sql
الجداول الأساسية: profiles, settings, categories, providers, products, topup_methods, orders, topups, ledger, admin_log. كما يحتوي على دوال الطلبات والإيداع اليدوي ومراجعة الإيداعات وإدارة الطلبات والأرصدة.

### 001_full_migration.sql
يوسّع قاعدة البيانات لتشمل الأدوار والصلاحيات، متغيرات المنتجات، بيانات خدمات المزودين وسجلاتهم، Webhook events، الأكواد الرقمية، عناصر الطلبات وسجل الحالات، المدفوعات والسحوبات، الدعم، الإشعارات، المفضلة، البانرات والصفحات والأسئلة والكوبونات والخصومات وسجلات النظام وملاحظات الإدارة. ويضيف أعمدة إعدادات وحقولاً للمنتجات والمزودين والطلبات والملفات الشخصية.

### 002_orders_v2.sql
يضيف `place_order_v2` مع احتساب السعر داخل قاعدة البيانات ومفتاح idempotency، ودالة استرداد تعتمد على صلاحية `orders.refund`.

### 003_provider_queue.sql — أضيفت في هذه الجولة
أضيفت كترحيل جديد additive لتأسيس طابور دائم للطلبات التي تتطلب API، مع:
- منع إدراج المهمة نفسها مرتين.
- claim باستخدام `FOR UPDATE SKIP LOCKED`.
- قفل المهمة برمز UUID.
- إكمال المهمة أو تصنيف فشلها.
- تحويل النتيجة الملتبسة/timeout إلى `manual_review` بدلاً من إعادة الإرسال العمياء.
- حماية دوال العامل لتقبل `service_role` فقط.

**مهم:** لا يوجد Worker أو Adapter فعلي في الحزمة بعد؛ لا تعتبر طبقة Queue تكاملاً مع مزود حقيقي.

## 4) مراجعة أمنية أولية للكود

- `src/lib/supabase/admin.ts` يستخدم `server-only`، ومفتاح الخدمة لا يُقرأ من متغير عام للمتصفح.
- دالة إنشاء الطلب لا تقبل السعر من المتصفح، بل تستدعي `place_order_v2`.
- `place_order_v2` يقفل صف الملف الشخصي قبل خصم الرصيد، ويستخدم idempotency key.
- سياسات RLS الأساسية تقيد قراءة الطلبات والحركات المالية بمالك السجل أو صلاحية الإدارة.
- Migration 001 يمنح تحديث أعمدة الملف الشخصي غير الحساسة فقط، ولا يمنح المستخدم تحديث الرصيد أو أعلام الإدارة.

نقاط تتطلب مراجعة/اختباراً إضافياً:
- اختبار جميع سياسات RLS فعلياً بهويات anon/authenticated/service_role على مشروع Supabase منفصل.
- مراجعة دوال SQL القديمة والجديدة مع حالات سباق وتكرار ورفض/استرداد.
- اختبار صلاحيات Storage لمسارات إثبات التحويل والمرفقات.
- عدم وجود تكاملات Webhook أو مزود حقيقية في الكود المرفق للتحقق من توقيعاتها.
- إعداد أول مدير عبر SQL يدوياً كما يشرح README السابق؛ يجب تنفيذ ذلك من قناة إدارية آمنة وتوثيق الحساب.
- لا توجد في الواجهة إدارة لصلاحيات الموظفين أو سجل تدقيق تشغيلي.

## 5) ملاحظات تشغيل وبناء

- `package.json` يحدد Node >=20، ويستخدم Next 15.5 وReact 19.
- `railway.json` يجهز خدمة ويب وفحص `/api/health` فقط.
- `.env.example` يحتوي متغيرات Supabase العامة والخاصة و`SITE_URL`.
- لا يوجد تعريف Worker مستقل أو متغيرات خاصة به.
- حاولت تثبيت الاعتماديات عبر `npm ci` مرتين، لكن العملية تجاوزت مهلة التنفيذ ولم تكتمل؛ لذلك لم يمكن تشغيل `tsc` أو lint أو build في بيئة هذه المراجعة.
- لا توجد نتائج اختبار تشغيل حقيقي لـ Supabase Auth/RLS أو Railway في هذه الجولة.
- الادعاءات الموجودة في README القديم عن نجاح اختبارات سابقة لم أتمكن من إعادة إثباتها، لذلك لا أتبناها كتقرير اختبار جديد.

## 6) نواقص كبيرة حسب المتطلبات

- لا يوجد نظام USD/SYP أو سجل أسعار صرف.
- لا يوجد VIP 1–6 أو آلية خصم وترقية.
- لا يوجد Worker ولا Adapters حقيقية للمزودين، ولا إعداد Mapping عام لحقول الطلبات.
- لا توجد إدارة API Stores أو Wallet Integrations.
- لا توجد واجهات إيداع/سحب كاملة.
- لا توجد واجهة Super Admin Dashboard.
- لا توجد واجهة إدارة الأدوار والصلاحيات.
- لا يوجد Google OAuth مثبت أو TOTP/Recovery Codes/Session UI.
- لا يوجد Web Push/VAPID.
- لا توجد اختبارات آلية للسيناريوهات المالية أو E2E.
- تعدد اللغة والاتجاه والثيم ليس مكتملاً في كامل التطبيق.

## 7) ما تم تغييره في هذه الجولة

1. إضافة `supabase/003_provider_queue.sql` كقاعدة آمنة لطابور تنفيذ API.
2. تحديث README لتوثيق الترتيب الصحيح للترحيلات، والتمييز بين Queue وبين Adapter/Worker غير الموجودين.
3. إضافة هذا التقرير مع توضيح الاختبارات التي لم تُنفذ والميزات غير المكتملة.

## 8) نتيجة الاختبارات في هذه الجولة

| الاختبار | النتيجة |
|---|---|
| قراءة ZIP واستخراج الملفات | نجح |
| جرد الملفات والمسارات | نجح |
| مراجعة package.json وRailway و.env.example | تمت |
| مراجعة ملفات SQL الثلاثة | تمت قراءة وفهرسة الكائنات الرئيسية |
| npm ci | لم يكتمل؛ تجاوز مهلة التنفيذ |
| TypeScript | لم يُنفذ |
| Lint | لم يُنفذ |
| Next.js Build | لم يُنفذ |
| تطبيق migrations على PostgreSQL/Supabase | لم يُنفذ |
| اختبارات Auth/RLS الحقيقية | لم تُنفذ |
| اختبار Railway Production | لم يُنفذ |

**الخلاصة:** هذه النسخة قاعدة مشروع قابلة للاستكمال وليست متجراً مكتملاً بالمواصفات المطلوبة. لا تنشر الترحيل الجديد أو تفعّل منتجات API في الإنتاج قبل مراجعة SQL على نسخة staging، وإضافة Worker/Adapters واختبارها.

---

## 9) متابعة التطوير — 2026-12-07 (Provider Worker)

تمت إضافة طبقة تنفيذ أولية قابلة للتشغيل، دون الادعاء بأنها تكامل كامل مع كل مزود:

- `workers/provider-worker.mjs`: عامل مستقل يستطلع `claim_provider_job` ويعالج مهمة واحدة في كل دورة.
- `workers/provider-adapter.mjs`: Adapter عام HTTP يدعم حالياً `none`, `bearer`, `api_key_header`, `basic`، مع ترويسات إضافية ثابتة.
- `supabase/004_provider_execution.sql`: إعدادات Adapter إضافية، Mapping على مستوى المنتج، نقل الطلب إلى `sending` عند الحجز، واستعادة المهام المتروكة إلى `manual_review`، وإعادة إدراج يدوية مشروطة بصلاحية `providers.manage`.
- `railway.worker.json`: إعداد خدمة Railway منفصلة للعامل.
- `npm run worker` و`npm run test:providers`.

### ضمانات التنفيذ في هذه المرحلة

- لا يتم تسجيل Authorization أو قيم payload في `provider_logs`؛ يسجل فقط أسماء حقول الطلب وملخص مفاتيح الاستجابة.
- يشترط HTTPS لعناوين المزودين في الإنتاج، ويُرفض تغيير origin عبر endpoint.
- لا يعاد إرسال الطلب تلقائياً بعد timeout أو انقطاع الشبكة أو استجابة لا تثبت النجاح؛ تنتقل المهمة إلى `manual_review`.
- يتم استخدام idempotency header فقط إذا أعلن المدير أن المزود يدعمه وضبط اسم الترويسة.
- انتهاء lease للعامل يحول المهمة إلى مراجعة يدوية ولا يعيدها تلقائياً للطابور.

### اختبارات منفذة فعلياً

| الاختبار | النتيجة |
|---|---|
| `node --check` لملفات العامل والـ Adapter والاختبار | نجح |
| `npm run test:providers` | 8 اختبارات ناجحة |
| رفض HTTP في الإنتاج | نجح |
| رفض endpoint غير نسبي | نجح |
| رفض OAuth2 غير المنفذ في generic adapter | نجح |
| اختبار Mapping واستجابة نجاح صريحة | نجح |
| Required/Optional fields والتحقق والقيم الافتراضية | نجح |
| تصنيف انقطاع الشبكة كحالة ملتبسة | نجح |
| `npm ci` | لم يكتمل ضمن مهلة 120 ثانية |
| TypeScript / Next Build / Lint | لم تُنفذ لعدم اكتمال تثبيت الاعتماديات |
| تطبيق Migration 004 على PostgreSQL/Supabase | لم يُنفذ؛ لا توجد قاعدة staging متاحة |

### قيود لم تُحل بعد

- لا توجد لوحة إدارة UI للمزودين حتى الآن؛ إعدادات Adapter حالياً تدار من قاعدة البيانات/بيئة التشغيل.
- OAuth2 وHMAC وpolling وwebhooks وتزامن كتالوج الخدمات وAdapters الخاصة بكل مزود غير منفذة.
- لا يوجد اختبار end-to-end مع مزود حقيقي أو sandbox، ولا يمكن اعتماد تنفيذ الطلبات الحقيقية قبل ذلك.
- لا تزال بقية متطلبات العملات وVIP والإيداعات ولوحة Super Admin خارج نطاق هذه الجولة.

## Phase 4 — Provider administration UI (2026-12-07)

Added `/admin/providers` with permission-gated server rendering and server actions for create/update, enable/disable, and a bounded GET health check. Provider credentials remain environment-variable references (`secret_ref`); the UI never accepts or stores raw secrets. The health check requires a same-origin relative `health_endpoint`, uses HTTPS (except local development), has an 8-second timeout, disables redirects, updates provider health metadata, and writes a provider log. The page is linked in the site header only when `has_permission('providers.manage')` returns true.

Added `supabase/005_provider_admin_logs.sql` to align the legacy provider RLS policy with the existing delegated `providers.manage` permission and allow authorized test-log inserts. This migration has not been applied to any database.

Limitations: the generic adapter still supports only `none`, Bearer, API-key header, and Basic auth. HMAC/OAuth2, provider-specific product catalog import, full product mapping editor, provider failover, and order status polling/webhooks are not complete. The health check is a GET-only endpoint test and does not validate purchase execution. No external provider credentials or documentation were available.

## Phase 4.1 — Product/provider mapping UI

Added `/admin/mapping`, which loads internal products, configured providers, and existing `provider_products` records, then lets authorized staff bind a product to a provider/service and edit the JSON request field map plus required/optional input definitions. Server-side validation checks JSON shape, field names/types, provider existence, and that a selected external service belongs to the selected provider. Both `products.manage` and `providers.manage` are required for writes. The page is linked beside provider administration in the header.

This is a mapping editor for already-known provider product rows, not a catalog importer. It does not claim that external services can be discovered or imported automatically; that requires provider-specific catalog API documentation and adapters.


## Phase 5 — Currency & VIP (2026-12-07)

### Added
- `supabase/006_currency_vip.sql`: additive USD/SYP currency configuration, historical exchange-rate table, VIP levels 1–6, product exclusions, RLS policies, admin RPCs, and server-side quote RPC.
- `/admin/pricing`: admin page for currency enable/default configuration, exchange-rate updates/history, and VIP discount/threshold settings.
- Server actions call permission-gated RPCs; navigation visibility checks `prices.manage`.

### Verification performed
- `npm run test:providers`: 8/8 passing.
- `npm run typecheck`: blocked by incomplete local `node_modules` (missing type definition files for cookie, json5, node, react, react-dom).
- `npm ci --ignore-scripts --no-audit --no-fund`: timed out; no successful dependency installation.
- SQL migration was statically reviewed but was NOT executed against PostgreSQL/Supabase.
- Next.js build and lint were NOT run successfully.

### Important remaining financial work
- The existing checkout RPC has not yet been changed to apply VIP discount and store immutable currency/rate/discount snapshots in each new order.
- Currency conversion is not yet a wallet multi-currency ledger; existing profile balance remains the legacy single numeric balance.
- VIP automatic/manual promotions, spend aggregation, and wholesale approval workflow are not implemented.
- No production/staging database or provider credentials were accessed. Do not deploy this migration or treat currency/VIP checkout as production-ready until SQL and financial transaction tests pass.

## Phase 6 continuation — 2026-12-07

Implemented `supabase/007_atomic_checkout_currency.sql` and switched the product
checkout action to `place_order_v3`. The checkout function recalculates pricing,
VIP discount and exchange-rate snapshots inside PostgreSQL, locks the wallet row,
checks idempotency, debits the existing USD-denominated wallet and writes the order,
order item and ledger entry in one transaction. The order history now displays the
saved currency/rate/VIP details. The product form allows USD/SYP quote selection.

Verified in this environment:
- `node --check` for the provider worker and adapter: passed.
- `npm run test:providers`: 8/8 passed.
- `npm run typecheck`: blocked by incomplete `node_modules` type packages (`cookie`,
  `json5`, `node`, `react`, `react-dom`).
- Next.js production build and PostgreSQL migration execution: not run.

Important limitation: the wallet remains USD-denominated. SYP is a saved order quote
currency only in this phase. Automatic VIP promotion, full deposit conversion and
live database integration tests are not yet complete. Do not deploy the migration
until tested on a staging database and backed up.


## Phase 7 update — wallet deposits

Implemented in this source tree:
- Added `008_wallet_deposits_ledger.sql` with additive top-up metadata, private proof storage policies, server-side USD credit calculation, exchange-rate snapshot, idempotency, permission-checked review, ledger posting, and customer notifications.
- Added customer deposit form and deposit history to `/account/wallet`.
- Added `/admin/deposits` review queue and permission-gated navigation.
- Existing withdrawal request/review routines were already present in migration 001; they were retained rather than duplicated.

Not yet verified against a live database/provider:
- Migration 008 has not been applied to Supabase.
- Storage bucket policies and signed proof URLs require staging verification.
- Automatic deposits remain unsupported until an actual payment provider integration and signature-verified webhook exist.
- No real payment was initiated or credited during development.

Validation performed for Phase 7:
- `node --check` passed for both provider worker JavaScript files.
- `npm run test:providers`: 8/8 tests passed.
- `npm run build` could not start because the provided `node_modules` tree is incomplete (`next: not found`).
- `npm run typecheck` could not complete because required `@types` packages are empty/missing in the provided `node_modules` tree.
- No PostgreSQL client or connected Supabase database was available, so migration 008 was reviewed statically but not executed.

---

## Phase 13 addendum — current continuation status (2026-12-07)

The sections above describe the original supplied archive and earlier phase history; they are not the current feature inventory. The current continued source includes phases 1–13. See `COMPLETION_STATUS.md` and `AUDIT_REPORT_PHASE13.md` for the latest implementation and verification boundary.

Phase 13 closes a direct `user_roles` privilege-escalation path by revoking authenticated direct DML and routing role changes through the audited RPC, with a database trigger as defense in depth. It also adds outbound provider URL restrictions, browser security headers and a GitHub Actions CI workflow. Current local worker checks pass and the Phase 13 test suite passes 13/13. Full dependency install, typecheck, lint, Next.js build and Supabase migration/RLS tests remain pending clean CI/staging execution.
