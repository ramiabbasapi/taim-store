-- TAIM STORE · Phase 21 · صور الأقسام ووسائل الإيداع (اختيارية)
-- آمن لإعادة التشغيل. الصفحات العامة تعمل حتى قبل تشغيله (تعرض الإيموجي والتدرج بدل الصورة).
alter table public.categories    add column if not exists image_url text;
alter table public.topup_methods add column if not exists image_url text;
