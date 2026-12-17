-- Keep unavailable products visible while preventing new purchases.
alter table public.products
  add column if not exists is_available boolean not null default true;

comment on column public.products.is_available is
  'When false, the product remains visible in the catalog but cannot be purchased.';
