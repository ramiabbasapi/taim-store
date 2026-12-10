-- Run only on disposable/staging Supabase after migration 024.
begin;
do $$
declare f oid;
begin
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='provider_queue' and column_name='poll_attempts')
     or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='provider_queue' and column_name='max_poll_attempts') then
    raise exception 'Provider queue polling columns are missing';
  end if;
  f:=to_regprocedure('public.defer_provider_job(bigint,uuid,text,integer)');
  if f is null then raise exception 'Missing defer_provider_job RPC'; end if;
  if has_function_privilege('authenticated',f,'EXECUTE') then raise exception 'Authenticated can execute defer_provider_job'; end if;
  if not has_function_privilege('service_role',f,'EXECUTE') then raise exception 'Service role cannot execute defer_provider_job'; end if;
end $$;
rollback;
