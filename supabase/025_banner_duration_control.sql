begin;

alter table public.banners
  add column if not exists duration_seconds int not null default 5
  check (duration_seconds between 2 and 30);

commit;
