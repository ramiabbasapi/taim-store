-- Run only on a disposable/staging Supabase database after migration 023.
begin;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='products' and column_name='purchase_model'
  ) then
    raise exception 'Missing products.purchase_model';
  end if;
  if exists (
    select 1 from public.products
    where purchase_model not in ('fixed_packages_with_id','instant_purchase','manual_quantity_with_id')
  ) then
    raise exception 'Invalid product purchase model exists';
  end if;
end $$;

rollback;
