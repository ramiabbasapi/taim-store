alter table public.products
  add column if not exists short_description_ar text,
  add column if not exists short_description_en text;

comment on column public.products.short_description_ar is
  'Optional short Arabic product summary shown in storefront.';
comment on column public.products.short_description_en is
  'Optional short English product summary shown in storefront.';
