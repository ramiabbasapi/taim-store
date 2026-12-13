CREATE OR REPLACE FUNCTION public.admin_stock_code_inventory()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  select case when private.is_admin() then
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'product_id', grouped.product_id,
          'product_name', grouped.product_name,
          'variant_id', grouped.variant_id,
          'variant_name', grouped.variant_name,
          'available_count', grouped.available_count,
          'sold_count', grouped.sold_count
        )
        order by grouped.product_name, grouped.variant_name
      ),
      '[]'::jsonb
    )
  else
    '[]'::jsonb
  end
  from (
    select
      dc.product_id,
      p.name as product_name,
      dc.variant_id,
      coalesce(pv.name_ar, 'المنتج الأساسي') as variant_name,
      count(*) filter (where dc.status = 'available')::integer as available_count,
      count(*) filter (where dc.status = 'sold')::integer as sold_count
    from public.digital_codes dc
    join public.products p on p.id = dc.product_id
    left join public.product_variants pv on pv.id = dc.variant_id
    group by dc.product_id, p.name, dc.variant_id, pv.name_ar
  ) grouped
$function$;
