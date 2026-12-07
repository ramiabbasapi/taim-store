# TAIM STORE (Next.js) — المرحلة 2

متجر شحن رقمي: Next.js 15 (App Router) + TypeScript + Tailwind + Zod + Supabase.

## الحالة الفعلية
**يعمل ومُختبَر:** قاعدة البيانات (3 ملفات SQL شُغّلت على PostgreSQL 16 مرتين دون أخطاء + اختبارات أمنية)، `tsc` و`next build` و`next lint`، تشغيل الخادم والمسارات.
**لم يُختبر:** الاتصال بـ Supabase الحقيقي (Auth/RLS مع JWT فعلي) — لا يوجد مشروع Supabase في بيئتي.
**مبني:** دخول/تسجيل/استعادة كلمة المرور، حماية المسارات، الرئيسية، المنتجات، تفاصيل المنتج + الطلب، طلباتي، المحفظة وسجل العمليات.
**غير مبني بعد:** بقية الصفحات الـ24، لوحة الإدارة، السلة، الإيداع/السحب من الواجهة، محول المزودين، CMS، الإشعارات/البريد، Google OAuth، اختبارات آلية، shadcn/ui (مكونات بسيطة بدلاً منه).

## التشغيل
1. في Supabase → SQL Editor شغّل بالترتيب: `supabase/000_base_schema.sql` ثم `001_full_migration.sql` ثم `002_orders_v2.sql`
   (إن كان 000 مشغّلاً سابقاً فتخطَّه).
2. انسخ `.env.example` إلى `.env.local` واملأ المفاتيح (Project Settings → API).
3. `npm install && npm run dev`
4. بعد تسجيل حسابك: `update public.profiles set is_admin=true where email='بريدك';`

## Railway
ارفع المستودع إلى GitHub واربطه بـ Railway، وأضف متغيرات `.env.example` في Variables. فحص الصحة: `/api/health`.
أضف `SITE_URL` في Variables، واتبع `supabase/AUTH_SETUP.md` (Site URL وقوالب الإيميل وSMTP).

## ملاحظات أمنية
- السعر يُحسب داخل `place_order_v2` في قاعدة البيانات، ولا يُقبل من المتصفح.
- `idempotency_key` يمنع الخصم المكرر عند إعادة الإرسال.
- مفتاح `service_role` في `src/lib/supabase/admin.ts` فقط (`server-only`).
- الحذف مستحيل لمستخدم له حركات مالية (دفتر القيود غير قابل للتعديل): استخدم الحظر `banned`.
