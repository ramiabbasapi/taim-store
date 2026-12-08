-- TAIM STORE · Phase 21 · المفضلة (قلب المنتج)
-- كل عميل يرى ويعدّل مفضلته فقط (RLS). آمن لإعادة التشغيل.
create table if not exists public.favorites (
  user_id    uuid   not null references auth.users(id) on delete cascade,
  product_id int    not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
create index if not exists favorites_user_idx on public.favorites (user_id, created_at desc);

alter table public.favorites enable row level security;

drop policy if exists favorites_select_own on public.favorites;
create policy favorites_select_own on public.favorites for select to authenticated using (auth.uid() = user_id);
drop policy if exists favorites_insert_own on public.favorites;
create policy favorites_insert_own on public.favorites for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists favorites_delete_own on public.favorites;
create policy favorites_delete_own on public.favorites for delete to authenticated using (auth.uid() = user_id);

revoke all on public.favorites from anon, public;
grant select, insert, delete on public.favorites to authenticated;
