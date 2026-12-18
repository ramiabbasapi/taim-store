-- Expand supported purchase quantities beyond PostgreSQL int4 while preserving existing rows and checkout behavior.
ALTER TABLE public.products
  ALTER COLUMN min_qty TYPE bigint USING min_qty::bigint,
  ALTER COLUMN max_qty TYPE bigint USING max_qty::bigint;

ALTER TABLE public.provider_products
  ALTER COLUMN min_qty TYPE bigint USING min_qty::bigint,
  ALTER COLUMN max_qty TYPE bigint USING max_qty::bigint;

ALTER TABLE public.orders
  ALTER COLUMN qty TYPE bigint USING qty::bigint;

ALTER TABLE public.order_items
  ALTER COLUMN qty TYPE bigint USING qty::bigint;

ALTER TABLE public.product_packages
  ALTER COLUMN quantity TYPE bigint USING quantity::bigint;

ALTER TABLE public.product_variants
  ALTER COLUMN quantity TYPE bigint USING quantity::bigint;

-- Remove the old int4 RPC signatures first to avoid PostgREST overload ambiguity.
DROP FUNCTION public.place_order_v4(integer, bigint, text, integer, text, text, jsonb);
DROP FUNCTION public.place_order_v3(integer, bigint, text, integer, text, text);
DROP FUNCTION public.create_checkout_intent(bigint, bigint, bigint, text, integer, text, text, jsonb);

CREATE OR REPLACE FUNCTION public.create_checkout_intent(p_product_id bigint, p_variant_id bigint, p_package_id bigint, p_target text, p_qty bigint, p_idempotency_key text, p_currency text DEFAULT 'USD'::text, p_dynamic_fields jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_package public.product_packages%rowtype;
  v_unit numeric(18,4);
  v_subtotal numeric(18,4);
  v_currency_total numeric(18,2);
  v_usd_total numeric(18,2);
  v_rate numeric(24,10);
  v_order public.orders%rowtype;
  v_fulfillment text;
  v_cost_usd numeric(18,2);
  v_provider_adapter text;
  v_provider_catalog jsonb;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 16 then raise exception 'valid idempotency key required'; end if;
  if p_qty is null or p_qty < 1 then raise exception 'quantity must be positive'; end if;

  select * into v_product from public.products
  where id=p_product_id and active and not is_archived and is_available for share;
  if not found then raise exception 'product unavailable'; end if;
  if p_qty < v_product.min_qty or p_qty > v_product.max_qty then raise exception 'quantity outside allowed range'; end if;
  if v_product.purchase_model <> 'instant_purchase' and coalesce(trim(p_target),'') = '' then raise exception 'recipient is required'; end if;
  if v_product.purchase_model = 'fixed_packages_with_id' and p_package_id is null and p_variant_id is null then raise exception 'select a package'; end if;
  if v_product.purchase_model = 'fixed_packages_with_id' and p_qty <> 1 then raise exception 'fixed package quantity must be one'; end if;
  if v_product.purchase_model <> 'fixed_packages_with_id' and p_package_id is not null then raise exception 'packages are not valid for this purchase model'; end if;

  if coalesce(trim(p_target),'') not in ('', 'manual_request')
     and v_product.target_regex is not null and p_target !~ v_product.target_regex then
    raise exception 'recipient format is invalid';
  end if;
  if jsonb_typeof(coalesce(p_dynamic_fields,'{}'::jsonb)) <> 'object' then raise exception 'dynamic fields must be an object'; end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(v_product.required_fields,'[]'::jsonb)) f
    where coalesce((f->>'required')::boolean,false)
      and coalesce(trim(coalesce(p_dynamic_fields,'{}'::jsonb)->>(f->>'key')),'') = ''
      and coalesce(f->>'key','') <> 'target'
  ) then raise exception 'one or more required fields are missing'; end if;
  if p_currency is null or not exists(select 1 from public.supported_currencies where code=p_currency and enabled) then
    raise exception 'currency unavailable';
  end if;

  v_unit := v_product.unit_price;
  if p_variant_id is not null then
    select * into v_variant from public.product_variants where id=p_variant_id and product_id=p_product_id and active;
    if not found then raise exception 'variant unavailable'; end if;
    v_unit := v_variant.price;
  end if;
  if p_package_id is not null then
    select * into v_package from public.product_packages where id=p_package_id and product_id=p_product_id and active;
    if not found then raise exception 'package unavailable'; end if;
    if p_qty <> 1 then raise exception 'package quantity must be one'; end if;
    v_unit := v_package.price;
  end if;

  v_subtotal := round(v_unit*p_qty,4);
  if p_currency='USD' then
    v_rate := 1;
  else
    select rate into v_rate from public.exchange_rates
    where base_currency='USD' and quote_currency=p_currency and effective_at<=now()
    order by effective_at desc,id desc limit 1;
    if v_rate is null or v_rate<=0 then raise exception 'exchange rate unavailable for %',p_currency; end if;
  end if;

  v_usd_total := round(v_subtotal,2);
  if v_usd_total < 0.01 then raise exception 'MINIMUM_ORDER_AMOUNT'; end if;
  -- The charged local amount must match the rounded USD wallet debit, not the unrounded unit subtotal.
  v_currency_total := round(v_usd_total*v_rate,2);
  v_cost_usd := round(coalesce(v_product.cost_price,0)*p_qty,2);
  v_fulfillment := coalesce(v_product.fulfillment,v_product.delivery_type,'manual');
  if v_fulfillment='api' or v_product.delivery_type='api' then
    if v_product.provider_id is null or v_product.provider_product_id is null
       or not exists(select 1 from public.providers pr where pr.id=v_product.provider_id and pr.active)
       or not exists(select 1 from public.provider_products pp where pp.id=v_product.provider_product_id and pp.provider_id=v_product.provider_id and pp.active) then
      raise exception 'API_PROVIDER_MAPPING_REQUIRED';
    end if;

    select pr.adapter_code into v_provider_adapter
    from public.providers pr where pr.id=v_product.provider_id and pr.active;

    if v_provider_adapter='alzaeem_api' then
      select pp.raw_catalog into v_provider_catalog
      from public.provider_products pp
      where pp.id=v_product.provider_product_id
        and pp.provider_id=v_product.provider_id
        and pp.active;

      if jsonb_typeof(v_provider_catalog->'qty_values')='array'
         and not exists (
           select 1
           from jsonb_array_elements_text(v_provider_catalog->'qty_values') as qv(value)
           where qv.value::numeric = p_qty
         ) then
        raise exception 'PROVIDER_QUANTITY_NOT_ALLOWED';
      end if;
    end if;
  elsif v_product.provider_id is not null then
    raise exception 'REMOVE_PROVIDER_MAPPING_FOR_NON_API_PRODUCT';
  end if;

  insert into public.orders(
    order_no,user_id,product_id,variant_id,package_id,product_name,target,dynamic_fields,
    qty,currency_code,exchange_rate_snapshot,unit_price,subtotal,total,cost_snapshot,cost,profit,
    base_amount_usd,final_amount_usd,currency_amount,provider_id,status,fulfillment,delivery_type,
    idempotency_key,confirmation_expires_at
  ) values(
    'TS-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
    v_uid,p_product_id,p_variant_id,p_package_id,v_product.name,coalesce(p_target,''),
    coalesce(p_dynamic_fields,'{}'::jsonb),p_qty,p_currency,v_rate,
    round(v_unit*v_rate,2),v_currency_total,v_currency_total,
    v_cost_usd,v_cost_usd,v_usd_total-v_cost_usd,
    v_usd_total,v_usd_total,v_currency_total,v_product.provider_id,'pending_confirmation',
    v_fulfillment,v_product.delivery_type,p_idempotency_key,now()+interval '10 seconds'
  ) on conflict(user_id,idempotency_key) do nothing returning * into v_order;

  if v_order.id is null then
    select * into v_order from public.orders where user_id=v_uid and idempotency_key=p_idempotency_key;
  end if;

  return jsonb_build_object('order_id',v_order.id,'order_no',v_order.order_no,'status',v_order.status,
    'total',v_order.total,'currency',v_order.currency_code,'confirmation_expires_at',v_order.confirmation_expires_at);
end
$function$;

CREATE OR REPLACE FUNCTION public.place_order_v3(p_product integer, p_variant bigint, p_target text, p_qty bigint, p_idem text, p_currency text DEFAULT 'USD'::text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 select public.create_checkout_intent(p_product::bigint,p_variant,null,p_target,p_qty,p_idem,p_currency,'{}'::jsonb)
$function$;

CREATE OR REPLACE FUNCTION public.place_order_v4(p_product integer, p_variant bigint, p_target text, p_qty bigint, p_idem text, p_currency text DEFAULT 'USD'::text, p_recipient jsonb DEFAULT '{}'::jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_product public.products%rowtype;
  v_intent jsonb;
  v_order_id bigint;
  v_target text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  select * into v_product from public.products
  where id=p_product and active and not is_archived;
  if not found then raise exception 'NO_PRODUCT'; end if;

  -- Instant-purchase items have no player ID; the storefront uses this sentinel
  -- only for its form state, so do not feed it into a product's player-ID regex.
  v_target:=case when v_product.purchase_model='instant_purchase' then '' else coalesce(p_target,'') end;

  v_intent:=public.create_checkout_intent(
    p_product::bigint,p_variant,null,v_target,p_qty,p_idem,p_currency,
    coalesce(p_recipient,'{}'::jsonb)
  );
  v_order_id:=(v_intent->>'order_id')::bigint;
  if v_order_id is null then raise exception 'CHECKOUT_INTENT_FAILED'; end if;

  update public.orders
  set recipient=coalesce(p_recipient,'{}'::jsonb),
      target=case when v_product.purchase_model='instant_purchase' then 'digital_code' else coalesce(p_target,'') end,
      confirmation_expires_at=now()
  where id=v_order_id and user_id=auth.uid() and status='pending_confirmation';

  perform public.confirm_checkout(v_order_id);
  return v_order_id;
end
$function$;

REVOKE ALL ON FUNCTION public.create_checkout_intent(bigint, bigint, bigint, text, bigint, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.place_order_v3(integer, bigint, text, bigint, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.place_order_v4(integer, bigint, text, bigint, text, text, jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_checkout_intent(bigint, bigint, bigint, text, bigint, text, text, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.place_order_v3(integer, bigint, text, bigint, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.place_order_v4(integer, bigint, text, bigint, text, text, jsonb) TO authenticated, service_role;
