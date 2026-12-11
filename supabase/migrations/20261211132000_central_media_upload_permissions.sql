-- Allow authorized catalog/content/finance/settings staff to upload public storefront media.
-- Existing product-images bucket, public reads, and private proof buckets remain unchanged.
begin;

drop policy if exists product_images_staff_insert on storage.objects;
create policy product_images_staff_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'product-images'
  and (
    (select private.has_permission('products.manage'))
    or (select private.has_permission('cms.manage'))
    or (select private.has_permission('finance.manage'))
    or (select private.has_permission('settings.manage'))
  )
);

drop policy if exists product_images_staff_update on storage.objects;
create policy product_images_staff_update
on storage.objects for update to authenticated
using (
  bucket_id = 'product-images'
  and (
    (select private.has_permission('products.manage'))
    or (select private.has_permission('cms.manage'))
    or (select private.has_permission('finance.manage'))
    or (select private.has_permission('settings.manage'))
  )
)
with check (
  bucket_id = 'product-images'
  and (
    (select private.has_permission('products.manage'))
    or (select private.has_permission('cms.manage'))
    or (select private.has_permission('finance.manage'))
    or (select private.has_permission('settings.manage'))
  )
);

drop policy if exists product_images_staff_delete on storage.objects;
create policy product_images_staff_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'product-images'
  and (
    (select private.has_permission('products.manage'))
    or (select private.has_permission('cms.manage'))
    or (select private.has_permission('finance.manage'))
    or (select private.has_permission('settings.manage'))
  )
);

commit;
