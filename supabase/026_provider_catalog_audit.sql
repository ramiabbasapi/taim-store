-- Extend provider audit action allowlist for catalog synchronization.
begin;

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
    'provider_connection_tested',
    'provider_catalog_synced'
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
  elsif p_action = 'provider_catalog_synced' then
    if jsonb_typeof(p_details->'products_count') is distinct from 'number'
       or (p_details->>'products_count')::numeric not between 1 and 5000
       or p_details - array['provider_id', 'products_count'] <> '{}'::jsonb then
      raise exception 'BAD_DETAILS';
    end if;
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
