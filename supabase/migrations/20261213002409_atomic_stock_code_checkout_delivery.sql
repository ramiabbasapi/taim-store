CREATE OR REPLACE FUNCTION public.confirm_checkout(p_order_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
  v_profile public.profiles%rowtype;
  v_code_ids bigint[];
  v_code_count integer := 0;
  v_new_status text;
begin
  if v_uid is null then raise exception 'authentication required'; end if;

  select * into v_order
  from public.orders
  where id = p_order_id and user_id = v_uid
  for update;
  if not found then raise exception 'order not found'; end if;

  if v_order.status <> 'pending_confirmation' then
    return jsonb_build_object('order_id',v_order.id,'status',v_order.status);
  end if;
  if now() < v_order.confirmation_expires_at then
    raise exception 'confirmation countdown has not elapsed';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_uid
  for update;
  if v_profile.banned or v_profile.frozen then raise exception 'account is restricted'; end if;
  if v_profile.balance < v_order.base_amount_usd then raise exception 'insufficient balance'; end if;

  -- Allocate matching product/variant codes under row locks. A shortage aborts before wallet debit.
  if v_order.delivery_type = 'stock_codes' then
    select coalesce(array_agg(id order by id), '{}'::bigint[])
      into v_code_ids
    from (
      select id
      from public.digital_codes
      where product_id = v_order.product_id
        and variant_id is not distinct from v_order.variant_id
        and status = 'available'
      order by id
      for update skip locked
      limit v_order.qty
    ) available_codes;

    v_code_count := cardinality(v_code_ids);
    if v_code_count <> v_order.qty then
      raise exception 'INSUFFICIENT_STOCK_CODES';
    end if;

    update public.digital_codes
    set status = 'sold', order_id = v_order.id, reserved_order_id = null,
        reserved_at = null, sold_at = now()
    where id = any(v_code_ids) and status = 'available';

    get diagnostics v_code_count = row_count;
    if v_code_count <> v_order.qty then
      raise exception 'INSUFFICIENT_STOCK_CODES';
    end if;
    v_new_status := 'completed';
  else
    v_new_status := case when v_order.fulfillment = 'api' then 'queued' else 'processing' end;
  end if;

  update public.profiles
  set balance = balance - v_order.base_amount_usd,
      lifetime_spend = lifetime_spend + v_order.base_amount_usd
  where id = v_uid;

  insert into public.ledger(user_id,kind,amount,currency_code,balance_after,note,reference_type,reference_id,idempotency_key)
  values(v_uid,'purchase',-v_order.base_amount_usd,'USD',v_profile.balance-v_order.base_amount_usd,
    'Purchase '||v_order.order_no,'order',v_order.id::text,'purchase:'||v_order.id::text)
  on conflict(user_id,idempotency_key) do nothing;

  update public.orders
  set status = v_new_status,
      confirmed_at = now(),
      completed_at = case when v_new_status = 'completed' then now() else completed_at end,
      fulfilled_at = case when v_new_status = 'completed' then now() else fulfilled_at end
  where id = v_order.id;

  insert into public.order_items(order_id,product_id,variant_id,package_id,product_name,qty,unit_price,total,currency_code,exchange_rate_snapshot,vip_discount_percent)
  values(v_order.id,v_order.product_id,v_order.variant_id,v_order.package_id,v_order.product_name,v_order.qty,
    v_order.unit_price,v_order.total,v_order.currency_code,v_order.exchange_rate_snapshot,v_order.vip_discount_percent);

  return jsonb_build_object('order_id',v_order.id,'order_no',v_order.order_no,'status',v_new_status,'total',v_order.total);
end
$function$;
