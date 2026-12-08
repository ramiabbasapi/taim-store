-- TAIM STORE — 003: durable provider queue foundation
-- Additive migration. Run after 000_base_schema.sql, 001_full_migration.sql and 002_orders_v2.sql.
-- Does not remove or rewrite existing financial/order data.
begin;

create table if not exists public.provider_queue (
  id bigserial primary key,
  order_id bigint not null unique references public.orders(id) on delete restrict,
  provider_id int references public.providers(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending','processing','retry','manual_review','completed','failed')),
  attempts int not null default 0 check (attempts >= 0),
  max_attempts int not null default 3 check (max_attempts between 1 and 20),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  lock_token uuid,
  last_error text,
  external_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists provider_queue_ready_idx
  on public.provider_queue(status, available_at, created_at)
  where status in ('pending','retry');
create index if not exists provider_queue_stale_idx
  on public.provider_queue(locked_at)
  where status='processing';

alter table public.provider_queue enable row level security;
revoke all on public.provider_queue from anon, authenticated;
grant all on public.provider_queue to service_role;

-- Queue API orders created by place_order_v2. The unique order_id prevents duplicate enqueue.
create or replace function public.enqueue_provider_order()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status='queued' and (
    coalesce(new.delivery_type,'')='api'
    or exists(select 1 from public.products p where p.id=new.product_id and p.fulfillment='api')
  ) then
    insert into public.provider_queue(order_id,provider_id)
    values(new.id,new.provider_id)
    on conflict (order_id) do nothing;
  end if;
  return new;
end $$;

drop trigger if exists orders_enqueue_provider on public.orders;
create trigger orders_enqueue_provider
after insert on public.orders
for each row execute function public.enqueue_provider_order();

-- Backfill only eligible historical queued API orders. Existing queue rows are untouched.
insert into public.provider_queue(order_id,provider_id)
select o.id,o.provider_id
from public.orders o
where o.status='queued'
  and (
    coalesce(o.delivery_type,'')='api'
    or exists(select 1 from public.products p where p.id=o.product_id and p.fulfillment='api')
  )
on conflict (order_id) do nothing;

-- Claim exactly one ready task with SKIP LOCKED. A service-role JWT is mandatory.
create or replace function public.claim_provider_job()
returns table (
  queue_id bigint,
  order_id bigint,
  provider_id int,
  attempt int,
  lock_token uuid
)
language plpgsql security definer set search_path=public as $$
declare v_id bigint; v_token uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'FORBIDDEN';
  end if;

  select q.id into v_id
  from public.provider_queue q
  where q.status in ('pending','retry')
    and q.available_at <= now()
  order by q.available_at, q.id
  for update skip locked
  limit 1;

  if v_id is null then return; end if;
  v_token := gen_random_uuid();

  return query
  update public.provider_queue q
  set status='processing',
      attempts=q.attempts+1,
      locked_at=now(),
      lock_token=v_token,
      updated_at=now()
  where q.id=v_id
  returning q.id,q.order_id,q.provider_id,q.attempts,q.lock_token;
end $$;

-- A completed response is the only path that marks an API order completed.
create or replace function public.complete_provider_job(
  p_queue_id bigint, p_lock_token uuid, p_external_ref text default null
) returns void language plpgsql security definer set search_path=public as $$
declare q public.provider_queue;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  select * into q from public.provider_queue
  where id=p_queue_id and status='processing' and lock_token=p_lock_token
  for update;
  if not found then raise exception 'STALE_LOCK'; end if;

  update public.provider_queue
  set status='completed', external_ref=p_external_ref, completed_at=now(),
      locked_at=null, lock_token=null, updated_at=now(), last_error=null
  where id=p_queue_id;

  update public.orders
  set status='completed', provider_ref=p_external_ref, fulfilled_at=now(),
      updated_at=now(), last_error=null
  where id=q.order_id and status in ('queued','sending','processing');
end $$;

-- An ambiguous timeout MUST be routed to manual review; never retry/failover automatically.
create or replace function public.fail_provider_job(
  p_queue_id bigint,
  p_lock_token uuid,
  p_error text,
  p_retryable boolean default false,
  p_ambiguous boolean default true,
  p_retry_delay_seconds int default 60
) returns text language plpgsql security definer set search_path=public as $$
declare q public.provider_queue; next_state text;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  select * into q from public.provider_queue
  where id=p_queue_id and status='processing' and lock_token=p_lock_token
  for update;
  if not found then raise exception 'STALE_LOCK'; end if;

  if p_ambiguous then
    next_state := 'manual_review';
  elsif p_retryable and q.attempts < q.max_attempts then
    next_state := 'retry';
  else
    next_state := 'failed';
  end if;

  update public.provider_queue
  set status=next_state,
      last_error=left(coalesce(p_error,'Provider execution failed'),2000),
      available_at=case when next_state='retry'
        then now()+make_interval(secs=>greatest(5,least(coalesce(p_retry_delay_seconds,60),86400)))
        else available_at end,
      locked_at=null, lock_token=null, updated_at=now()
  where id=p_queue_id;

  if next_state='manual_review' then
    update public.orders set status='processing',
      last_error='Manual review required: '||left(coalesce(p_error,'ambiguous provider result'),1500),
      updated_at=now()
    where id=q.order_id;
  elsif next_state='retry' then
    update public.orders set status='queued',
      last_error=left(coalesce(p_error,'Provider retry scheduled'),1500),
      updated_at=now()
    where id=q.order_id;
  else
    -- Do not refund automatically here: refund policy must be an explicit admin action.
    update public.orders set status='rejected',
      last_error=left(coalesce(p_error,'Provider execution failed'),1500),
      updated_at=now()
    where id=q.order_id;
  end if;

  return next_state;
end $$;

revoke execute on function public.claim_provider_job() from public, anon, authenticated;
grant execute on function public.claim_provider_job() to service_role;
revoke execute on function public.complete_provider_job(bigint,uuid,text) from public, anon, authenticated;
grant execute on function public.complete_provider_job(bigint,uuid,text) to service_role;
revoke execute on function public.fail_provider_job(bigint,uuid,text,boolean,boolean,int) from public, anon, authenticated;
grant execute on function public.fail_provider_job(bigint,uuid,text,boolean,boolean,int) to service_role;

commit;
