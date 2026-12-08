-- Additive safeguards for provider refunds and atomic stock-code fulfillment.
-- Review and apply only after checking the live migration history on staging.
begin;

-- Active, retryable, or ambiguous provider jobs must not be refunded until the
-- provider result is resolved. Definitively failed jobs remain refundable.
create or replace function public.refund_order(p_order bigint,p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare
  o public.orders;
  new_balance numeric(14,3);
  refund_key text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('orders.refund') then raise exception 'FORBIDDEN'; end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  if o.status in ('refunded','cancelled') then raise exception 'ALREADY_REFUNDED'; end if;
  if o.status in ('completed','done') then raise exception 'ALREADY_COMPLETED'; end if;
  if o.status not in ('failed','rejected') then raise exception 'ORDER_NOT_REFUNDABLE'; end if;
  if o.price is null or o.price<=0 then raise exception 'INVALID_REFUND_AMOUNT'; end if;

  if o.delivery_type='api' or o.provider_id is not null then
    if not exists (
      select 1 from public.provider_queue q
      where q.order_id=o.id and q.status='failed'
    ) then
      raise exception 'PROVIDER_RESULT_UNCONFIRMED';
    end if;
  end if;

  if exists (
    select 1 from public.ledger l
    where l.user_id=o.user_id and l.kind='refund'
      and (
        (l.reference_type='order' and l.reference_id=o.id::text)
        or l.idempotency_key='refund:'||o.id::text
        or (l.reference_type is null and l.note='استرجاع طلب #'||o.id and l.amount=o.price)
      )
  ) then raise exception 'ALREADY_REFUNDED'; end if;

  refund_key := 'refund:'||o.id::text;
  if exists(select 1 from public.ledger where idempotency_key=refund_key) then
    raise exception 'REFUND_LEDGER_EXISTS';
  end if;
  update public.profiles set balance=balance+o.price
    where id=o.user_id returning balance into new_balance;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
    values(o.user_id,'refund',o.price,new_balance,'order',o.id::text,
      coalesce(p_note,'استرجاع طلب #'||o.id),refund_key);
  update public.orders set status='refunded',note=coalesce(p_note,note),updated_at=now() where id=o.id;
  perform public.log_admin('refund_order',jsonb_build_object('id',o.id,'amount',o.price,'note',left(coalesce(p_note,''),500)));
end $$;
revoke all on function public.refund_order(bigint,text) from public,anon;
grant execute on function public.refund_order(bigint,text) to authenticated;

-- Lock the order before the queue row so refunds and manual requeues serialize
-- in the same order and a requeue cannot race a completed refund.
create or replace function public.admin_requeue_provider_job(p_queue_id bigint,p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare q public.provider_queue; o public.orders; target_order bigint; target_status text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('providers.manage') then raise exception 'FORBIDDEN'; end if;
  if char_length(trim(coalesce(p_note,''))) < 8 then raise exception 'REVIEW_NOTE_REQUIRED'; end if;

  select order_id,status into target_order,target_status from public.provider_queue where id=p_queue_id;
  if not found then raise exception 'NO_JOB'; end if;
  if target_status not in ('manual_review','failed') then raise exception 'NOT_REQUEUEABLE'; end if;
  select * into o from public.orders where id=target_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  select * into q from public.provider_queue where id=p_queue_id for update;
  if not found or q.order_id<>o.id then raise exception 'NO_JOB'; end if;
  if q.status not in ('manual_review','failed') then raise exception 'NOT_REQUEUEABLE'; end if;
  if o.status not in ('processing','failed') then raise exception 'ORDER_NOT_REQUEUEABLE'; end if;

  update public.provider_queue set status='pending',attempts=0,available_at=now(),
    locked_at=null,lock_token=null,
    last_error='Manually requeued after verification: '||left(trim(p_note),1000),updated_at=now()
  where id=q.id;
  update public.orders set status='queued',last_error=null,updated_at=now() where id=o.id;
  perform public.log_admin('provider_job_requeued',
    jsonb_build_object('queue_id',q.id,'order_id',q.order_id,'note',left(trim(p_note),1000)));
end $$;
revoke all on function public.admin_requeue_provider_job(bigint,text) from public,anon;
grant execute on function public.admin_requeue_provider_job(bigint,text) to authenticated;

-- Normalize legacy/API fulfillment before the enqueue trigger observes the order.
create or replace function public.normalize_order_delivery_type()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  configured_type text;
  legacy_type text;
  configured_provider int;
begin
  if new.product_id is null then return new; end if;
  select p.delivery_type,p.fulfillment,p.provider_id
    into configured_type,legacy_type,configured_provider
    from public.products p where p.id=new.product_id for share;
  if not found then return new; end if;

  if configured_type in ('stock_codes','staff') then
    new.delivery_type:=configured_type;
  elsif configured_type='api' or legacy_type='api' then
    new.delivery_type:='api';
  else
    new.delivery_type:='manual';
  end if;

  if new.delivery_type='api' then
    new.provider_id:=coalesce(new.provider_id,configured_provider);
    if new.provider_id is null or not exists(
      select 1 from public.providers where id=new.provider_id and active
    ) then
      raise exception 'PROVIDER_UNAVAILABLE';
    end if;
    new.status:='queued';
  elsif new.delivery_type='stock_codes' then
    new.status:='processing';
  end if;
  return new;
end $$;
revoke all on function public.normalize_order_delivery_type() from public,anon,authenticated;
drop trigger if exists orders_normalize_delivery_type on public.orders;
create trigger orders_normalize_delivery_type before insert on public.orders
for each row execute function public.normalize_order_delivery_type();

-- Reserve exactly one available code per purchased unit. The order and wallet
-- debit are in the same transaction, so an inventory shortage rolls checkout back.
create or replace function public.fulfill_stock_code_order()
returns trigger language plpgsql security definer set search_path=public as $$
declare
  code_ids bigint[];
  selected_count bigint;
  updated_count bigint;
begin
  if new.delivery_type is distinct from 'stock_codes' then return new; end if;
  if new.product_id is null or new.qty<1 then raise exception 'INVALID_STOCK_ORDER'; end if;
  if new.qty>100 then raise exception 'MAX_STOCK_ORDER_QTY'; end if;

  select array_agg(selected.id order by selected.id),count(*)
    into code_ids,selected_count
  from (
    select c.id from public.digital_codes c
    where c.product_id=new.product_id
      and c.variant_id is not distinct from new.variant_id
      and c.status='available'
    order by c.id
    limit new.qty
    for update skip locked
  ) selected;

  if coalesce(selected_count,0)<>new.qty then raise exception 'OUT_OF_STOCK'; end if;
  update public.digital_codes
    set status='sold',order_id=new.id,sold_at=now()
    where id=any(code_ids) and status='available';
  get diagnostics updated_count=row_count;
  if updated_count<>new.qty then raise exception 'OUT_OF_STOCK'; end if;

  update public.orders
    set status='completed',fulfilled_at=now(),updated_at=now()
    where id=new.id;
  return new;
end $$;
revoke all on function public.fulfill_stock_code_order() from public,anon,authenticated;
drop trigger if exists orders_fulfill_stock_code on public.orders;
create trigger orders_fulfill_stock_code after insert on public.orders
for each row execute function public.fulfill_stock_code_order();

-- Customers can read only sold codes attached to their own orders.
drop policy if exists digital_codes_customer_delivered_read on public.digital_codes;
create policy digital_codes_customer_delivered_read on public.digital_codes
  for select to authenticated
  using (
    status='sold'
    and exists (
      select 1 from public.orders o
      where o.id=digital_codes.order_id and o.user_id=auth.uid()
    )
  );
grant select on public.digital_codes to authenticated;

create or replace function public.admin_stock_code_inventory()
returns table (
  product_id int,
  product_name text,
  variant_id bigint,
  variant_name text,
  available_count bigint,
  sold_count bigint
)
language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('products.manage') then raise exception 'FORBIDDEN'; end if;

  return query
  with inventory as (
    select c.product_id,c.variant_id,
      count(*) filter (where c.status='available') as available_count,
      count(*) filter (where c.status='sold') as sold_count
    from public.digital_codes c
    group by c.product_id,c.variant_id
  ), stock_options as (
    select p.id as product_id,p.name as product_name,v.id as variant_id,v.name_ar as variant_name
    from public.products p
    join public.product_variants v on v.product_id=p.id
    where p.delivery_type='stock_codes'
    union all
    select p.id,p.name,null::bigint,'المنتج'::text
    from public.products p
    where p.delivery_type='stock_codes'
      and not exists(select 1 from public.product_variants v where v.product_id=p.id)
    union all
    select p.id,p.name,null::bigint,'المنتج الأساسي'::text
    from public.products p
    join inventory i on i.product_id=p.id and i.variant_id is null
    where p.delivery_type='stock_codes'
      and exists(select 1 from public.product_variants v where v.product_id=p.id)
  )
  select s.product_id,s.product_name,s.variant_id,s.variant_name,
    coalesce(i.available_count,0),coalesce(i.sold_count,0)
  from stock_options s
  left join inventory i
    on i.product_id=s.product_id and i.variant_id is not distinct from s.variant_id
  order by s.product_name,s.variant_name;
end $$;
revoke all on function public.admin_stock_code_inventory() from public,anon;
grant execute on function public.admin_stock_code_inventory() to authenticated;

commit;
