-- Product management uses products.manage in the provider catalog and product mapping screens.
-- Keep catalog.manage access for existing staff while allowing products.manage staff to edit/archive products.
begin;
drop policy if exists products_staff_manage on public.products;
create policy products_staff_manage on public.products
for all to authenticated
using (
  (select private.has_permission('catalog.manage'))
  or (select private.has_permission('products.manage'))
)
with check (
  (select private.has_permission('catalog.manage'))
  or (select private.has_permission('products.manage'))
);
commit;
