-- TAIM STORE Phase 11: catalog image storage and deposit-proof cleanup permissions.
-- Additive only; does not remove or rewrite existing objects or financial records.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('product-images','product-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true,file_size_limit=5242880,
 allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists product_images_public_read on storage.objects;
create policy product_images_public_read on storage.objects for select to anon,authenticated
 using (bucket_id='product-images');
drop policy if exists product_images_admin_insert on storage.objects;
create policy product_images_admin_insert on storage.objects for insert to authenticated
 with check (bucket_id='product-images' and (storage.foldername(name))[1]='catalog'
   and public.has_permission('products.manage'));
drop policy if exists product_images_admin_delete on storage.objects;
create policy product_images_admin_delete on storage.objects for delete to authenticated
 using (bucket_id='product-images' and (storage.foldername(name))[1]='catalog'
   and public.has_permission('products.manage'));

-- The deposit form already removes an uploaded proof if the database transaction fails.
-- Allow only the owning user to clean up their own proof object.
drop policy if exists deposit_proofs_delete_own on storage.objects;
create policy deposit_proofs_delete_own on storage.objects for delete to authenticated
 using (bucket_id='deposit-proofs' and (storage.foldername(name))[1]=auth.uid()::text);
commit;
