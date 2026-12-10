-- Run only on a disposable/staging Supabase database after migration 022.
-- This test verifies API roles and the new dynamic-recipient RPC contract.
begin;

do $$
declare
  function_oid oid;
begin
  function_oid := to_regprocedure(
    'public.place_order_v4(integer,bigint,text,integer,text,text,jsonb)'
  );
  if function_oid is null then
    raise exception 'Missing place_order_v4 RPC';
  end if;
  if has_function_privilege('anon', function_oid, 'EXECUTE') then
    raise exception 'Anon can execute place_order_v4';
  end if;
  if not has_function_privilege('authenticated', function_oid, 'EXECUTE') then
    raise exception 'Authenticated users cannot execute place_order_v4';
  end if;
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name = 'recipient'
  ) then
    raise exception 'Orders recipient snapshot column is missing';
  end if;
end $$;

rollback;
