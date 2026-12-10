-- Run only on disposable/staging Supabase after migration 026.
begin;
do $$
declare definition text;
begin
  select pg_get_functiondef('public.admin_log_provider_action(text,jsonb)'::regprocedure) into definition;
  if position('provider_catalog_synced' in definition)=0 then
    raise exception 'Provider catalog audit action is not enabled';
  end if;
end $$;
rollback;
