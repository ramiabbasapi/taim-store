begin;
drop policy if exists identity_documents_delete_own_or_staff on storage.objects;
drop policy if exists identity_documents_delete_staff on storage.objects;
create policy identity_documents_delete_staff on storage.objects for delete to authenticated
using(bucket_id='identity-documents' and ((select private.has_permission('users.manage')) or (select private.is_admin())));
commit;
