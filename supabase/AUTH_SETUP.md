# إعداد الدخول والإيميلات (Supabase + Railway)

## 1) سبب خطأ localhost:3000
رابط التأكيد في الإيميل يرجع إلى **Site URL** المضبوط في Supabase، وقيمته الافتراضية `http://localhost:3000`.
الإصلاح (في لوحة Supabase → Authentication → URL Configuration):
- **Site URL** = رابط موقعك الحقيقي، مثال: `https://رابط-موقعك.up.railway.app`
- **Redirect URLs** أضف: `https://رابط-موقعك/**` و `http://localhost:3000/**` (للتجربة المحلية)

وفي Railway → Variables أضف: `SITE_URL=https://رابط-موقعك` (بدون / في النهاية).

## 2) قوالب الإيميل (شكل TAIM STORE)
Supabase → Authentication → Email Templates:
- **Confirm signup**: الصق محتوى `email-templates/confirm-signup.html`، والعنوان (Subject): `أكّد بريدك في TAIM STORE ✅`
- **Reset password**: الصق محتوى `email-templates/reset-password.html`، والعنوان: `استعادة كلمة المرور – TAIM STORE 🔑`

الروابط داخل القوالب تذهب إلى `/auth/confirm` (موجود في الكود) وتعمل حتى لو فتح المستخدم الرسالة من جهاز آخر.

## 3) أن لا يظهر المرسل «Supabase»
Supabase → Authentication → SMTP Settings → فعّل **Custom SMTP**:
- Sender name: `TAIM STORE`
- Sender email: بريد من **دومينك**، مثال `no-reply@دومينك.com`
- بيانات Host/Port/User/Password من مزود SMTP (مثل Resend أو Brevo)، ويلزم توثيق الدومين عند المزود (سجلات SPF/DKIM).
بدون SMTP خاص يبقى المرسل الافتراضي لـ Supabase وبحدود إرسال قليلة، وهو مخصص للتجربة فقط.
