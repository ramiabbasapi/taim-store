create or replace function public.admin_list_provider_jobs(
  p_status text default null,
  p_limit integer default 100
)
returns table (
  queue_id bigint,
  order_id bigint,
  provider_name text,
  queue_status text,
  attempts integer,
  max_attempts integer,
  last_error text,
  queue_created_at timestamptz,
  order_status text,
  product_name text,
  target text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private
as $$
begin
  if auth.uid() is null or not private.has_permission('providers.manage') then
    raise exception 'providers.manage permission required' using errcode = '42501';
  end if;

  if p_status is not null and p_status not in (
    'queued', 'processing', 'awaiting_response', 'completed', 'failed', 'manual_review'
  ) then
    raise exception 'invalid provider queue status' using errcode = '22023';
  end if;

  return query
  select
    q.id,
    q.order_id,
    pr.name,
    q.status,
    q.attempts,
    q.max_attempts,
    q.last_error,
    q.created_at,
    o.status,
    o.product_name,
    nullif(o.target, '')
  from public.provider_queue q
  join public.orders o on o.id = q.order_id
  left join public.providers pr on pr.id = q.provider_id
  where p_status is null or q.status = p_status
  order by q.created_at desc, q.id desc
  limit greatest(1, least(coalesce(p_limit, 100), 200));
end;
$$;

revoke all on function public.admin_list_provider_jobs(text, integer) from public, anon;
grant execute on function public.admin_list_provider_jobs(text, integer) to authenticated, service_role;
