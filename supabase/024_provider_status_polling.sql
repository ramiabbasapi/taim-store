-- TAIM STORE · Provider asynchronous status polling
-- Adds bounded polling for providers that acknowledge an order before fulfillment.
begin;

alter table public.provider_queue
  add column if not exists poll_attempts int not null default 0 check (poll_attempts >= 0),
  add column if not exists max_poll_attempts int not null default 20 check (max_poll_attempts between 1 and 100);

create or replace function public.defer_provider_job(
  p_queue_id bigint,
  p_lock_token uuid,
  p_external_ref text,
  p_delay_seconds int default 30
) returns text
language plpgsql security definer set search_path=public as $$
declare q public.provider_queue; next_state text;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  select * into q from public.provider_queue
   where id=p_queue_id and status='processing' and lock_token=p_lock_token
   for update;
  if not found then raise exception 'STALE_LOCK'; end if;
  if nullif(trim(coalesce(p_external_ref,'')),'') is null then raise exception 'PROVIDER_REFERENCE_REQUIRED'; end if;

  if q.poll_attempts >= q.max_poll_attempts then
    next_state := 'manual_review';
    update public.provider_queue
      set status=next_state, external_ref=left(p_external_ref,200),
          last_error='Provider polling limit reached; verify final status manually.',
          locked_at=null,lock_token=null,updated_at=now()
      where id=q.id;
    update public.orders set status='processing',
      last_error='Manual review required: provider polling limit reached.',updated_at=now()
      where id=q.order_id and status in ('queued','sending','processing');
  else
    next_state := 'retry';
    update public.provider_queue
      set status=next_state, external_ref=left(p_external_ref,200),
          poll_attempts=poll_attempts+1,
          available_at=now()+make_interval(secs=>greatest(5,least(coalesce(p_delay_seconds,30),3600))),
          locked_at=null,lock_token=null,last_error='Provider order accepted; awaiting final status.',
          updated_at=now()
      where id=q.id;
    update public.orders set status='queued',
      last_error='Provider accepted the order; fulfillment status is pending.',updated_at=now()
      where id=q.order_id and status in ('queued','sending','processing');
  end if;
  return next_state;
end $$;

revoke all on function public.defer_provider_job(bigint,uuid,text,int) from public,anon,authenticated;
grant execute on function public.defer_provider_job(bigint,uuid,text,int) to service_role;

commit;
