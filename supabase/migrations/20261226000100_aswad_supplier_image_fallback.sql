-- Use the supplier's verified product image unless a TAIM gallery override exists.
-- The supplier image is already restricted to the official ASWAD host by the catalog parser.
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
           coalesce(nullif(pp.raw_meta->>'taim_image_url', ''), nullif(pp.raw_catalog->>'image', '')) as image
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
