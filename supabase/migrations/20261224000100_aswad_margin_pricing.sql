-- ASWAD pricing by profit margin.
-- Every sellable ASWAD product gets a hidden TAIM product row (manual fulfilment, provider_sku = ASWAD id).
-- Selling price = supplier cost * (1 + margin%), unless the admin set a manual price override.
-- Products whose price would be below 0.01 USD per unit are NOT published: unit_price has only 4 decimals,
-- so such a price could not be represented accurately.

create unique index if not exists products_provider_sku_uidx
  on public.products (provider_sku) where provider_sku is not null;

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
    select pp.id as pp_id, pp.external_product_id as sku, pp.name, pp.active as pp_active, pp.cost_price as cost,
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
  select q.*,
         coalesce(q.price_override, round(q.cost * (1 + p_pct / 100), 4)) as price,
         jsonb_array_length(q.params) as n_params
  from qty q;

  -- Create or refresh the hidden product for every sellable item.
  insert into public.products (category_id, name, name_en, image_url, unit, unit_price, cost_price, profit_margin_pct,
                               min_qty, max_qty, purchase_model, delivery_type, fulfillment, target_label,
                               required_fields, optional_fields, provider_sku, provider_product_id, active, is_archived, is_available)
  select v_cat, s.name, s.name, s.image, 'وحدة', s.price, coalesce(s.cost, 0), p_pct,
         s.min_q, s.max_q,
         case when s.n_params = 0 then 'instant_purchase' when s.max_q > 1 then 'manual_quantity_with_id' else 'custom_fields' end,
         'manual', 'manual', coalesce(s.params->>0, 'المعرّف'),
         coalesce((select jsonb_agg(jsonb_build_object('key', k, 'label_ar', k, 'label_en', k, 'type', 'text', 'max_length', 256) order by o)
                   from jsonb_array_elements_text(s.params) with ordinality as t(k, o)), '[]'::jsonb),
         '[]'::jsonb, s.sku, s.pp_id, true, false, s.available
  from _aswad_src s
  where s.pp_active and s.cost is not null and s.price >= 0.01
  on conflict (provider_sku) where provider_sku is not null do update set
    name = excluded.name, name_en = excluded.name_en, image_url = excluded.image_url,
    unit_price = excluded.unit_price, cost_price = excluded.cost_price, profit_margin_pct = excluded.profit_margin_pct,
    min_qty = excluded.min_qty, max_qty = excluded.max_qty, purchase_model = excluded.purchase_model,
    target_label = excluded.target_label, required_fields = excluded.required_fields,
    provider_product_id = excluded.provider_product_id, active = true, is_archived = false, is_available = excluded.is_available;

  -- Anything no longer sellable (removed, hidden, or price too small) stops being sold.
  update public.products p set active = false
  where p.provider_sku is not null and p.active
    and (p_only is null or p.provider_sku = p_only)
    and not exists (select 1 from _aswad_src s where s.sku = p.provider_sku and s.pp_active and s.cost is not null and s.price >= 0.01);

  select count(*) filter (where pp_active and cost is not null and price >= 0.01),
         count(*) filter (where pp_active and (cost is null or price < 0.01))
    into v_published, v_skipped from _aswad_src;
  return jsonb_build_object('published', v_published, 'skipped_small_price', v_skipped);
end;
$$;

revoke all on function public.aswad_publish_catalog(numeric, text) from public, anon, authenticated;
grant execute on function public.aswad_publish_catalog(numeric, text) to service_role;
