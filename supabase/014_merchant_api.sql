-- TAIM STORE Phase 14: scoped, read-only Merchant API foundation.
-- No customer balance or order-creation capability is exposed in this phase.
begin;

create table if not exists public.merchant_api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null check (char_length(label) between 2 and 60),
  key_prefix text not null unique check (key_prefix ~ '^taim_[a-f0-9]{12}$'),
  secret_hash text not null check (secret_hash ~ '^[a-f0-9]{64}$'),
  scopes text[] not null default array['catalog.read']::text[],
  active boolean not null default true,
  expires_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  constraint merchant_api_scopes_allowed check (scopes <@ array['catalog.read','orders.read']::text[])
);
create index if not exists merchant_api_keys_user_created_idx on public.merchant_api_keys(user_id,created_at desc);

create table if not exists public.merchant_api_rate_windows (
  key_id uuid not null references public.merchant_api_keys(id) on delete cascade,
  window_start timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key(key_id,window_start)
);

alter table public.merchant_api_keys enable row level security;
alter table public.merchant_api_rate_windows enable row level security;
revoke all on public.merchant_api_keys, public.merchant_api_rate_windows from anon, authenticated;

create or replace function public.consume_merchant_api_quota(p_key uuid, p_limit integer default 60)
returns boolean language plpgsql security definer set search_path=public as $$
declare w timestamptz := date_trunc('minute',now()); n integer;
begin
  if p_limit < 1 or p_limit > 600 then return false; end if;
  if not exists(select 1 from public.merchant_api_keys where id=p_key and active and (expires_at is null or expires_at>now())) then return false; end if;
  insert into public.merchant_api_rate_windows(key_id,window_start,request_count)
  values(p_key,w,1)
  on conflict(key_id,window_start) do update
    set request_count=public.merchant_api_rate_windows.request_count+1
    where public.merchant_api_rate_windows.request_count < p_limit
  returning request_count into n;
  if n is null then return false; end if;
  update public.merchant_api_keys set last_used_at=now() where id=p_key;
  delete from public.merchant_api_rate_windows where window_start < now()-interval '2 hours';
  return true;
end $$;
revoke all on function public.consume_merchant_api_quota(uuid,integer) from public,anon,authenticated;
grant execute on function public.consume_merchant_api_quota(uuid,integer) to service_role;

commit;
