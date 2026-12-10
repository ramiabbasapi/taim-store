-- TAIM STORE · Explicit purchase model per product
-- Additive migration; existing products are classified conservatively.
begin;

alter table public.products
  add column if not exists purchase_model text not null default 'manual_quantity_with_id';

update public.products p
set purchase_model = case
  when p.delivery_type = 'stock_codes' then 'instant_purchase'
  when exists (select 1 from public.product_variants v where v.product_id = p.id) then 'fixed_packages_with_id'
  else 'manual_quantity_with_id'
end;

alter table public.products
  drop constraint if exists products_purchase_model_check;

alter table public.products
  add constraint products_purchase_model_check
  check (purchase_model in ('fixed_packages_with_id','instant_purchase','manual_quantity_with_id'));

commit;
