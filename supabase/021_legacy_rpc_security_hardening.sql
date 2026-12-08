-- Retire obsolete financial/order RPCs and normalize SECURITY DEFINER paths.
-- Apply only after reviewing the target database migration history.
begin;

-- These RPCs have no call sites in the current application. New flows use the
-- versioned, permission-checked RPCs documented in the release audit.
revoke all on function public.place_order(int,text,int)
  from public, anon, authenticated, service_role;
revoke all on function public.place_order_v2(int,bigint,text,int,text)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_topup(int,text,numeric,text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_review_topup(bigint,boolean,text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_set_order(bigint,text,text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_adjust_balance(uuid,numeric,text)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_set_user(uuid,boolean,boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.admin_stats()
  from public, anon, authenticated, service_role;

-- Stock-code fulfillment now happens atomically in the order trigger from
-- migration 020; no application call site uses this older reservation RPC.
revoke all on function public.reserve_digital_code(int,bigint,bigint)
  from public, anon, authenticated, service_role;

-- The generic logger must not be callable directly: otherwise callers could
-- forge arbitrary admin_log rows. Provider actions use a narrowly scoped RPC.
revoke all on function public.log_admin(text,jsonb)
  from public, anon, authenticated, service_role;

-- These helpers are invoked by triggers or other database functions only.
revoke all on function public.refresh_customer_vip(uuid)
  from public, anon, authenticated, service_role;

do $$
declare
  trigger_function record;
  definer_function record;
begin
  for trigger_function in
    select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as arguments
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype = 'trigger'::regtype
  loop
    execute format(
      'revoke all on function %I.%I(%s) from public, anon, authenticated, service_role',
      trigger_function.nspname, trigger_function.proname, trigger_function.arguments
    );
  end loop;

  -- Keep untrusted schemas and temporary objects out of every definer's name
  -- resolution path. Existing function bodies use schema-qualified objects.
  for definer_function in
    select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as arguments
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.prosecdef
  loop
    execute format(
      'alter function %I.%I(%s) set search_path = pg_catalog, pg_temp',
      definer_function.nspname, definer_function.proname, definer_function.arguments
    );
  end loop;
end
$$;

-- Provider audit events are constrained by action, provider existence and the
-- caller's database permission; the caller identity is always auth.uid().
create or replace function public.admin_log_provider_action(
  p_action text,
  p_details jsonb
) returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('providers.manage') then raise exception 'FORBIDDEN'; end if;
  if p_action is null or p_action not in (
    'provider_created',
    'provider_updated',
    'provider_enabled',
    'provider_disabled',
    'provider_connection_tested'
  ) then
    raise exception 'BAD_ACTION';
  end if;
  if p_details is null or octet_length(p_details::text) > 8192 then
    raise exception 'BAD_DETAILS';
  end if;
  p_details := p_details - 'actor';
  if jsonb_typeof(p_details) is distinct from 'object'
     or coalesce(p_details->>'provider_id', '') !~ '^[1-9][0-9]{0,9}$'
     or not exists (
       select 1 from public.providers p
       where p.id::text = p_details->>'provider_id'
     ) then
    raise exception 'BAD_DETAILS';
  end if;
  if p_action in ('provider_created', 'provider_updated') then
    if jsonb_typeof(p_details->'code') is distinct from 'string'
       or char_length(p_details->>'code') not between 2 and 30
       or p_details->>'code' !~ '^[a-z0-9_]+$'
       or not exists (
         select 1 from public.providers p
         where p.id::text = p_details->>'provider_id'
           and p.code = p_details->>'code'
       )
       or exists (
         select 1 from jsonb_object_keys(p_details) as item(key)
         where key not in ('provider_id', 'code')
       ) then
      raise exception 'BAD_DETAILS';
    end if;
  elsif p_action in ('provider_enabled', 'provider_disabled') then
    if p_details - 'provider_id' <> '{}'::jsonb then raise exception 'BAD_DETAILS'; end if;
  else
    if jsonb_typeof(p_details->'ok') is distinct from 'boolean'
       or (p_details ? 'http_status'
           and jsonb_typeof(p_details->'http_status') not in ('number', 'null'))
       or p_details - array['provider_id', 'ok', 'http_status'] <> '{}'::jsonb then
      raise exception 'BAD_DETAILS';
    end if;
  end if;

  insert into public.admin_log(admin_id, action, details)
  values (auth.uid(), p_action, p_details);
end
$$;
revoke all on function public.admin_log_provider_action(text,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_log_provider_action(text,jsonb)
  to authenticated;

commit;
