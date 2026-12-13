-- Allow products to request an arbitrary set of customer-provided fields
-- without forcing a quantity or Player ID input.
alter table public.products
  drop constraint if exists products_purchase_model_check;

alter table public.products
  add constraint products_purchase_model_check
  check (purchase_model in (
    'fixed_packages_with_id',
    'instant_purchase',
    'manual_quantity_with_id',
    'custom_fields'
  ));

notify pgrst, 'reload schema';
