-- ASWAD real-quantity pricing.
-- The customer types the real quantity (within the supplier's min/max). Prices per unit can be tiny
-- (e.g. 0.000016 USD per chat coin), so:
--   1) products.unit_price / cost_price get 12 decimals (were 4),
--   2) create_checkout_intent keeps that precision while computing the total (it rounded the unit price
--      to 4 decimals before). Order totals are still rounded to cents, as before.
-- Products whose supplier quantity is a fixed list of values (not a min/max range) are not published,
-- because the storefront cannot restrict quantity to a list.
-- The function body below is the previous create_checkout_intent with ONE change: v_unit numeric(24,12).

alter table public.products alter column unit_price type numeric(24,12);
alter table public.products alter column cost_price type numeric(24,12);

create unique index if not exists products_provider_sku_uidx
  on public.products (provider_sku) where provider_sku is not null;

CREATE OR REPLACE FUNCTION public.create_checkout_intent(
  p_product_id bigint,
  p_variant_id bigint,
  p_package_id bigint,
  p_target text,
  p_qty integer,
  p_idempotency_key text,
  p_currency text DEFAULT 'USD'::text,
  p_dynamic_fields jsonb DEFAULT '{}'::jsonb
)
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
  v_unit numeric(24,12);
  v_subtotal numeric(18,4);
  v_currency_total numeric(18,2);
  v_usd_total numeric(18,2);
  v_rate numeric(24,10);
  v_order public.orders%rowtype;
  v_fulfillment text;
  v_cost_usd numeric(18,2);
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

create or replace function public.aswad_publish_catalog(p_pct numeric, p_only text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider bigint;
  v_cat bigint;
  v_published int;
  v_skipped int;
begin
  if p_pct is null or p_pct < 0 or p_pct > 1000 then raise exception 'invalid margin'; end if;
  select id into v_provider from public.providers where code = 'aswad_topup';
  if v_provider is null then raise exception 'ASWAD provider is not set up'; end if;
  select id into v_cat from public.categories where slug = 'aswad-hidden';
  if v_cat is null then
    insert into public.categories (title, slug, active) values ('ASWAD', 'aswad-hidden', false) returning id into v_cat;
  end if;

  create temporary table _aswad_src on commit drop as
  with base as (
    select pp.id as pp_id, pp.external_product_id as sku, pp.name, pp.active as pp_active, coalesce(case when jsonb_typeof(pp.raw_catalog->'cost') = 'number' then (pp.raw_catalog->'cost')::text::numeric end, pp.cost_price) as cost,
           case when jsonb_typeof(pp.raw_catalog->'params') = 'array' then pp.raw_catalog->'params' else '[]'::jsonb end as params,
           pp.raw_catalog->'qtyValues' as q,
           (pp.raw_catalog->>'available') = 'true' as available,
           case when (pp.raw_meta->>'taim_price_usd') ~ '^[0-9]+(\.[0-9]+)?$' and (pp.raw_meta->>'taim_price_usd')::numeric > 0
                then (pp.raw_meta->>'taim_price_usd')::numeric end as price_override,
           nullif(pp.raw_meta->>'taim_image_url', '') as image
    from public.provider_products pp
    where pp.provider_id = v_provider and (p_only is null or pp.external_product_id = p_only)
  ), qty as (
    select b.*,
      case jsonb_typeof(b.q)
        when 'object' then case when (b.q->>'min') ~ '^[1-9][0-9]{0,8}$' and (b.q->>'max') ~ '^[1-9][0-9]{0,8}$' and (b.q->>'max')::int >= (b.q->>'min')::int then (b.q->>'min')::int else 1 end
        when 'array' then coalesce((select min(e::int) from jsonb_array_elements_text(b.q) e where e ~ '^[1-9][0-9]{0,8}$'), 1)
        else 1 end as min_q,
      case jsonb_typeof(b.q)
        when 'object' then case when (b.q->>'min') ~ '^[1-9][0-9]{0,8}$' and (b.q->>'max') ~ '^[1-9][0-9]{0,8}$' and (b.q->>'max')::int >= (b.q->>'min')::int then (b.q->>'max')::int else 1 end
        when 'array' then coalesce((select max(e::int) from jsonb_array_elements_text(b.q) e where e ~ '^[1-9][0-9]{0,8}$'), 1)
        else 1 end as max_q
    from base b
  )
  select z.*,
         (z.pack is not null and z.price > 0 and z.max_p >= 1 and z.max_p >= z.min_p
          and z.price * z.max_p >= 0.01 -- the largest order must reach the 0.01 USD minimum
          and z.cost is not null and z.cost >= 0 and jsonb_typeof(z.q) is distinct from 'array') as sellable
  from (
    select y.*,
           coalesce(y.price_override, round(y.unit_cost * y.pack, 12)) as price,
           case when y.pack = 1 then y.min_q else ceil(y.min_q::numeric / y.pack)::int end as min_p,
           case when y.pack = 1 then y.max_q else floor(y.max_q::numeric / y.pack)::int end as max_p
    from (
      select x.*, jsonb_array_length(x.params) as n_params,
             x.cost * (1 + p_pct / 100) as unit_cost,
             case when x.cost is null then null else 1 end as pack
      from qty x
    ) y
  ) z;

  -- Create or refresh the hidden product for every sellable item.
  insert into public.products (category_id, name, name_en, image_url, unit, unit_price, cost_price, profit_margin_pct,
                               min_qty, max_qty, purchase_model, delivery_type, fulfillment, target_label,
                               required_fields, optional_fields, provider_sku, provider_product_id, active, is_archived, is_available, provider_field_map)
  select v_cat, case when s.pack > 1 then s.name || ' - كل ' || s.pack else s.name end, case when s.pack > 1 then s.name || ' - per ' || s.pack else s.name end, s.image,
         case when s.pack > 1 then s.pack || ' وحدة' else 'وحدة' end, s.price, round(coalesce(s.cost, 0), 12), p_pct,
         s.min_p, s.max_p,
         case when s.n_params = 0 then 'instant_purchase' when s.max_p > 1 then 'manual_quantity_with_id' else 'custom_fields' end,
         'manual', 'manual', coalesce(s.params->>0, 'المعرّف'),
         coalesce((select jsonb_agg(jsonb_build_object('key', k, 'label_ar', k, 'label_en', k, 'type', 'text', 'max_length', 256) order by o)
                   from jsonb_array_elements_text(s.params) with ordinality as t(k, o)), '[]'::jsonb),
         '[]'::jsonb, s.sku, s.pp_id, true, false, s.available,
         jsonb_build_object('pack_size', s.pack)
  from _aswad_src s
  where s.pp_active and s.sellable
  on conflict (provider_sku) where provider_sku is not null do update set
    name = excluded.name, name_en = excluded.name_en, image_url = excluded.image_url,
    unit_price = excluded.unit_price, cost_price = excluded.cost_price, profit_margin_pct = excluded.profit_margin_pct,
    min_qty = excluded.min_qty, max_qty = excluded.max_qty, purchase_model = excluded.purchase_model,
    target_label = excluded.target_label, required_fields = excluded.required_fields,
    provider_product_id = excluded.provider_product_id, provider_field_map = excluded.provider_field_map, unit = excluded.unit, active = true, is_archived = false, is_available = excluded.is_available;

  -- Anything no longer sellable (removed, hidden, or price too small) stops being sold.
  update public.products p set active = false
  where p.provider_sku is not null and p.active
    and (p_only is null or p.provider_sku = p_only)
    and not exists (select 1 from _aswad_src s where s.sku = p.provider_sku and s.pp_active and s.sellable);

  select count(*) filter (where pp_active and sellable),
         count(*) filter (where pp_active and not sellable)
    into v_published, v_skipped from _aswad_src;
  return jsonb_build_object('published', v_published, 'skipped', v_skipped);
end;
$$;

revoke all on function public.aswad_publish_catalog(numeric, text) from public, anon, authenticated;
grant execute on function public.aswad_publish_catalog(numeric, text) to service_role;
