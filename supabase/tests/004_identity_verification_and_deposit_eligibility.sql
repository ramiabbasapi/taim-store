-- Regression contract for identity verification and deposit eligibility.
do $$
begin
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='identity_verifications' and c.relrowsecurity) then
    raise exception 'identity_verifications must exist with RLS enabled';
  end if;
  if not exists (select 1 from storage.buckets where id='identity-documents' and public=false) then
    raise exception 'identity-documents bucket must remain private';
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='identity_documents_delete_staff' and cmd='DELETE' and qual like '%users.manage%') then
    raise exception 'identity documents must be deletable only by authorized staff';
  end if;
  if not exists (select 1 from pg_trigger where tgname='topups_verification_method_guard' and not tgisinternal) then
    raise exception 'topups verification eligibility guard is missing';
  end if;
  if exists (select 1 from public.profiles where identity_verified is true) then
    raise exception 'existing accounts must not be auto-verified by migration';
  end if;
  if exists (select 1 from public.verification_deposit_settings where configured is true) then
    raise exception 'existing deposit methods must remain unrestricted until each category is configured';
  end if;
  if not exists (select 1 from pg_indexes where schemaname='public' and indexname='identity_verifications_one_pending_per_user') then
    raise exception 'only one pending identity request per account must be enforced';
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='admin_review_identity_verification') then
    raise exception 'admin-only identity review function is missing';
  end if;
end $$;
