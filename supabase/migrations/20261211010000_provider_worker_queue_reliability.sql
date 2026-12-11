-- Restore the provider worker queue lifecycle used by the current worker.
-- Pending orders are polled; stale in-flight requests go to manual review, never blind retry.
create or replace function public.claim_provider_job()
returns setof public.provider_queue
language plpgsql
security definer
set search_path=pg_catalog,public,private
as $$
declare
  v_job_id bigint;
  v_lock_token uuid := gen_random_uuid();
begin
  if current_user not in ('postgres','service_role','supabase_admin') then
    raise exception 'service role required';
  end if;

  select id into v_job_id
  from public.provider_queue
  where status in ('queued','failed','awaiting_response')
    and next_attempt_at <= now()
  order by next_attempt_at, created_at
  for update skip locked
  limit 1;

  if v_job_id is null then return; end if;

  return query
  update public.provider_queue
  set status='processing',
      attempts=attempts+1,
      locked_at=now(),
      request_started_at=now(),
      lock_token=v_lock_token
  where id=v_job_id
  returning *;
end;
$$;
revoke all on function public.claim_provider_job() from public,anon,authenticated;
grant execute on function public.claim_provider_job() to service_role;

create or replace function public.defer_provider_job(
  p_queue_id bigint,
  p_lock_token uuid,
  p_external_ref text,
  p_delay_seconds integer default 30
)
returns void
language plpgsql
security definer
set search_path=pg_catalog,public,private
as $$
declare
  v_order_id bigint;
begin
  if current_user not in ('postgres','service_role','supabase_admin') then
    raise exception 'service role required';
  end if;

  update public.provider_queue
  set status='awaiting_response',
      external_ref=coalesce(nullif(p_external_ref,''),external_ref),
      next_attempt_at=now()+make_interval(secs=>greatest(10,least(coalesce(p_delay_seconds,30),3600))),
      last_response_at=now(),
      locked_at=null,
      lock_token=null
  where id=p_queue_id and status='processing' and lock_token=p_lock_token
  returning order_id into v_order_id;

  if v_order_id is null then raise exception 'job lock mismatch'; end if;

  update public.orders
  set status='awaiting_response'
  where id=v_order_id and status in ('queued','processing','awaiting_response');
end;
$$;
revoke all on function public.defer_provider_job(bigint,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.defer_provider_job(bigint,uuid,text,integer) to service_role;

create or replace function public.review_stale_provider_jobs(p_age_seconds integer default 180)
returns integer
language plpgsql
security definer
set search_path=pg_catalog,public,private
as $$
declare
  v_count integer := 0;
begin
  if current_user not in ('postgres','service_role','supabase_admin') then
    raise exception 'service role required';
  end if;

  with stale as (
    update public.provider_queue
    set status='manual_review',
        last_error='Worker lease expired while provider outcome may be unknown; verify provider order before retrying.',
        locked_at=null,
        lock_token=null,
        last_response_at=now()
    where status='processing'
      and locked_at < now()-make_interval(secs=>greatest(60,least(coalesce(p_age_seconds,180),86400)))
    returning order_id
  )
  update public.orders o
  set status='manual_review',
      error='Provider request outcome is unknown after worker lease expiry; verify provider order before retrying.'
  from stale
  where o.id=stale.order_id
    and o.status in ('queued','processing','awaiting_response');

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.review_stale_provider_jobs(integer) from public,anon,authenticated;
grant execute on function public.review_stale_provider_jobs(integer) to service_role;
