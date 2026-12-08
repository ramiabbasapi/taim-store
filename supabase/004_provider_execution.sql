-- TAIM STORE — 004: provider execution contract and safe queue recovery
-- Additive only. Apply after 003_provider_queue.sql on a backed-up staging database first.
begin;

-- Provider request/response contracts are configuration, never executable code.
alter table public.providers
  add column if not exists adapter_code text not null default 'generic_http'
    check (adapter_code in ('generic_http')),
  add column if not exists supports_idempotency boolean not null default false,
  add column if not exists health_checked_at timestamptz,
  add column if not exists consecutive_failures int not null default 0 check (consecutive_failures >= 0);

alter table public.products
  add column if not exists provider_field_map jsonb not null default '{}'::jsonb,
  add column if not exists required_fields jsonb not null default '[{"key":"target","type":"string","required":true}]'::jsonb,
  add column if not exists optional_fields jsonb not null default '[]'::jsonb;

alter table public.provider_queue
  add column if not exists request_started_at timestamptz,
  add column if not exists last_response_at timestamptz;

create index if not exists orders_provider_id_idx on public.orders(provider_id, created_at desc);

-- Claim also moves the order to sending; the lease token fences stale workers.
create or replace function public.claim_provider_job()
returns table (queue_id bigint, order_id bigint, provider_id int, attempt int, lock_token uuid)
language plpgsql security definer set search_path=public as $$
declare v_id bigint; v_order bigint; v_token uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  select q.id, q.order_id into v_id, v_order
  from public.provider_queue q
  where q.status in ('pending','retry') and q.available_at <= now()
  order by q.available_at, q.id
  for update skip locked limit 1;
  if v_id is null then return; end if;
  v_token := gen_random_uuid();
  return query
  update public.provider_queue q
  set status='processing', attempts=q.attempts+1, locked_at=now(), lock_token=v_token,
      request_started_at=now(), updated_at=now()
  where q.id=v_id
  returning q.id,q.order_id,q.provider_id,q.attempts,q.lock_token;
  update public.orders set status='sending', updated_at=now()
  where id=v_order and status in ('queued','sending');
end $$;
revoke execute on function public.claim_provider_job() from public, anon, authenticated;
grant execute on function public.claim_provider_job() to service_role;

-- A worker crash after claiming a task is an unknown provider outcome. Never auto-requeue it.
create or replace function public.review_stale_provider_jobs(p_age_seconds int default 180)
returns int language plpgsql security definer set search_path=public as $$
declare changed int;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  update public.provider_queue
  set status='manual_review',
      last_error='Worker lease expired; provider outcome is unknown. Verify with provider before retrying.',
      locked_at=null, lock_token=null, updated_at=now()
  where status='processing'
    and locked_at < now() - make_interval(secs=>greatest(60,least(coalesce(p_age_seconds,180),3600)));
  get diagnostics changed = row_count;

  update public.orders o
  set status='processing',
      last_error='Manual review required: worker lease expired; provider outcome is unknown.',
      updated_at=now()
  from public.provider_queue q
  where q.order_id=o.id and q.status='manual_review'
    and o.status in ('queued','sending','processing');
  return changed;
end $$;

revoke execute on function public.review_stale_provider_jobs(int) from public, anon, authenticated;
grant execute on function public.review_stale_provider_jobs(int) to service_role;

-- Explicit administrative requeue is guarded by a permission check and only allowed after manual verification.
create or replace function public.admin_requeue_provider_job(p_queue_id bigint, p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare q public.provider_queue;
begin
  if not public.has_permission('providers.manage') then raise exception 'FORBIDDEN'; end if;
  if length(trim(coalesce(p_note,''))) < 8 then raise exception 'REVIEW_NOTE_REQUIRED'; end if;
  select * into q from public.provider_queue where id=p_queue_id for update;
  if not found then raise exception 'NO_JOB'; end if;
  if q.status <> 'manual_review' then raise exception 'NOT_IN_MANUAL_REVIEW'; end if;
  update public.provider_queue set status='pending', attempts=0, available_at=now(),
    last_error='Manually requeued after verification: '||left(p_note,1000), updated_at=now()
  where id=p_queue_id;
  update public.orders set status='queued', last_error=null, updated_at=now()
  where id=q.order_id and status='processing';
  perform public.log_admin('provider_job_requeued', jsonb_build_object('queue_id',p_queue_id,'order_id',q.order_id,'note',left(p_note,1000)));
end $$;
revoke execute on function public.admin_requeue_provider_job(bigint,text) from public, anon;
grant execute on function public.admin_requeue_provider_job(bigint,text) to authenticated;

commit;
