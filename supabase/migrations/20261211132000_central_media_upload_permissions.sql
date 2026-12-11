-- Allow authorized catalog/content/finance/settings staff to upload public storefront media.
-- Existing product-images bucket, public reads, and private proof buckets remain unchanged.
begin;

drop policy if exists product_images_staff_insert on storage.objects;
create policy product_images_staff_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'product-images'
  and (
    (name like 'media/products/%' and (select private.has_permission('catalog.manage')))
    or (name like 'media/categories/%' and (select private.has_permission('catalog.manage')))
    or (name like 'media/banners/%' and (select private.has_permission('content.manage')))
    or (name like 'media/payment-methods/%' and (select private.has_permission('finance.manage')))
    or (name like 'media/brand/%' and (select private.has_permission('settings.manage')))
  )
);

drop policy if exists product_images_staff_update on storage.objects;
create policy product_images_staff_update
on storage.objects for update to authenticated
using (
  bucket_id = 'product-images'
  and (
    (name like 'media/products/%' and (select private.has_permission('catalog.manage')))
    or (name like 'media/categories/%' and (select private.has_permission('catalog.manage')))
    or (name like 'media/banners/%' and (select private.has_permission('content.manage')))
    or (name like 'media/payment-methods/%' and (select private.has_permission('finance.manage')))
    or (name like 'media/brand/%' and (select private.has_permission('settings.manage')))
  )
)
with check (
  bucket_id = 'product-images'
  and (
    (name like 'media/products/%' and (select private.has_permission('catalog.manage')))
    or (name like 'media/categories/%' and (select private.has_permission('catalog.manage')))
    or (name like 'media/banners/%' and (select private.has_permission('content.manage')))
    or (name like 'media/payment-methods/%' and (select private.has_permission('finance.manage')))
    or (name like 'media/brand/%' and (select private.has_permission('settings.manage')))
  )
);

drop policy if exists product_images_staff_delete on storage.objects;
create policy product_images_staff_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'product-images'
  and (
    (name like 'media/products/%' and (select private.has_permission('catalog.manage')))
    or (name like 'media/categories/%' and (select private.has_permission('catalog.manage')))
    or (name like 'media/banners/%' and (select private.has_permission('content.manage')))
    or (name like 'media/payment-methods/%' and (select private.has_permission('finance.manage')))
    or (name like 'media/brand/%' and (select private.has_permission('settings.manage')))
  )
);

-- Add scoped staff policies without removing the existing super-admin policies.
drop policy if exists products_staff_manage on public.products;
create policy products_staff_manage on public.products for all to authenticated
using ((select private.has_permission('catalog.manage')))
with check ((select private.has_permission('catalog.manage')));

drop policy if exists categories_staff_manage on public.categories;
create policy categories_staff_manage on public.categories for all to authenticated
using ((select private.has_permission('catalog.manage')))
with check ((select private.has_permission('catalog.manage')));

drop policy if exists banners_staff_manage on public.banners;
create policy banners_staff_manage on public.banners for all to authenticated
using ((select private.has_permission('content.manage')))
with check ((select private.has_permission('content.manage')));

drop policy if exists payment_methods_staff_manage on public.topup_methods;
create policy payment_methods_staff_manage on public.topup_methods for all to authenticated
using ((select private.has_permission('finance.manage')))
with check ((select private.has_permission('finance.manage')));

drop policy if exists settings_staff_manage on public.settings;
create policy settings_staff_manage on public.settings for all to authenticated
using ((select private.has_permission('settings.manage')))
with check ((select private.has_permission('settings.manage')));

commit;
