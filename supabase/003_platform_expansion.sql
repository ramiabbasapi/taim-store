-- TAIM STORE — توسعة آمنة: العملات وVIP وإعدادات المزودين وسجلات التنفيذ
-- Migration إضافية لا تحذف أو تعيد إنشاء أي بيانات موجودة.
begin;

alter table public.profiles
  add column if not exists vip_level smallint not null default 1 check (vip_level between 1 and 6);

alter table public.orders
  add column if not exists currency text not null default 'USD' check (currency in ('USD','SYP')),
  add column if not exists exchange_rate numeric(18,6) not null default 1 check (exchange_rate>0),
  add column if not exists subtotal_usd numeric(14,6),
  add column if not exists vip_discount numeric(7,3) not null default 0 check (vip_discount between 0 and 100),
  add column if not exists total_display numeric(18,3),
  add column if not exists provider_payload jsonb not null default '{}'::jsonb;

alter table public.providers
  add column if not exists timeout_ms integer not null default 15000 check (timeout_ms between 1000 and 60000),
  add column if not exists supports_services boolean not null default false,
  add column if not exists supports_balance boolean not null default false,
  add column if not exists supports_order_status boolean not null default false,
  add column if not exists supports_webhooks boolean not null default false;

create table if not exists public.vip_levels(
  level smallint primary key check(level between 1 and 6),
  name_ar text not null,
  name_en text not null,
  discount_percent numeric(5,2) not null default 0 check(discount_percent between 0 and 100),
  min_spend_usd numeric(14,3) not null default 0 check(min_spend_usd>=0),
  min_orders integer not null default 0 check(min_orders>=0),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.vip_levels(level,name_ar,name_en,discount_percent) values
 (1,'VIP 1','VIP 1',0),(2,'VIP 2','VIP 2',1),(3,'VIP 3','VIP 3',2),
 (4,'VIP 4','VIP 4',3),(5,'VIP 5','VIP 5',4),(6,'تاجر جملة','Wholesale',0)
on conflict(level) do nothing;

create table if not exists public.provider_credentials(
  provider_id integer primary key references public.providers(id) on delete cascade,
  encrypted_secret text not null,
  encrypted_webhook_secret text,
  updated_at timestamptz not null default now()
);
create table if not exists public.provider_service_mappings(
  id bigserial primary key,
  provider_product_id bigint not null references public.provider_products(id) on delete cascade,
  product_id integer not null references public.products(id) on delete cascade,
  variant_id bigint references public.product_variants(id) on delete cascade,
  field_mapping jsonb not null default '{}'::jsonb,
  priority smallint not null default 1,
  is_primary boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(provider_product_id,product_id,variant_id)
);
create index if not exists provider_mapping_product_idx on public.provider_service_mappings(product_id,priority);

create table if not exists public.provider_jobs(
  id bigserial primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  provider_id integer references public.providers(id) on delete set null,
  status text not null default 'queued' check(status in ('queued','processing','completed','failed','unknown','manual_review')),
  attempts integer not null default 0 check(attempts>=0),
  idempotency_key text not null unique,
  external_order_id text,
  request_snapshot jsonb not null default '{}'::jsonb,
  response_snapshot jsonb not null default '{}'::jsonb,
  last_error text,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists provider_jobs_queue_idx on public.provider_jobs(status,next_attempt_at) where status in ('queued','failed','unknown');

create table if not exists public.external_stores(
  id bigserial primary key,
  name text not null,
  base_url text not null,
  adapter_code text not null default 'generic_json',
  auth_type text not null default 'bearer' check(auth_type in ('none','bearer','api_key_header','basic','custom')),
  secret_ref text,
  config jsonb not null default '{}'::jsonb,
  active boolean not null default false,
  last_checked_at timestamptz,
  connection_status text not null default 'untested',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.wallet_integrations(
  id bigserial primary key,
  name text not null,
  code text not null unique,
  base_url text,
  auth_type text not null default 'none',
  secret_ref text,
  config jsonb not null default '{}'::jsonb,
  mode text not null default 'manual' check(mode in ('manual','api','hybrid')),
  active boolean not null default false,
  capabilities jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- تفعيل RLS مع إبقاء إدارة هذه الجداول عبر صلاحيات الخادم فقط.
alter table public.vip_levels enable row level security;
alter table public.provider_credentials enable row level security;
alter table public.provider_service_mappings enable row level security;
alter table public.provider_jobs enable row level security;
alter table public.external_stores enable row level security;
alter table public.wallet_integrations enable row level security;

drop policy if exists vip_levels_read on public.vip_levels;
create policy vip_levels_read on public.vip_levels for select to anon,authenticated using (enabled or public.has_permission('prices.manage'));
drop policy if exists vip_levels_admin on public.vip_levels;
create policy vip_levels_admin on public.vip_levels for all to authenticated using(public.has_permission('prices.manage')) with check(public.has_permission('prices.manage'));
drop policy if exists provider_credentials_admin on public.provider_credentials;
create policy provider_credentials_admin on public.provider_credentials for all to authenticated using(public.has_permission('providers.manage')) with check(public.has_permission('providers.manage'));
drop policy if exists provider_mapping_admin on public.provider_service_mappings;
create policy provider_mapping_admin on public.provider_service_mappings for all to authenticated using(public.has_permission('providers.manage')) with check(public.has_permission('providers.manage'));
drop policy if exists provider_jobs_admin on public.provider_jobs;
create policy provider_jobs_admin on public.provider_jobs for select to authenticated using(public.has_permission('providers.manage') or exists(select 1 from public.orders o where o.id=order_id and o.user_id=auth.uid()));
drop policy if exists external_stores_admin on public.external_stores;
create policy external_stores_admin on public.external_stores for all to authenticated using(public.has_permission('providers.manage')) with check(public.has_permission('providers.manage'));
drop policy if exists wallet_integrations_admin on public.wallet_integrations;
create policy wallet_integrations_admin on public.wallet_integrations for all to authenticated using(public.has_permission('providers.manage')) with check(public.has_permission('providers.manage'));

-- إصلاح خطأ مالي سابق: رفض السحب يعيد المبلغ مرة واحدة فقط (كان هناك UPDATE مكرر).
create or replace function public.admin_review_withdrawal(p_id bigint, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare w public.withdrawals;
begin
  if not public.has_permission('payments.review') then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('paid','rejected') then raise exception 'BAD_STATUS'; end if;
  select * into w from public.withdrawals where id=p_id and status='pending' for update;
  if not found then raise exception 'NOT_PENDING'; end if;
  if p_status='rejected' then
    update public.profiles set balance=balance+w.amount where id=w.user_id;
    insert into public.ledger(user_id,kind,amount,reference_type,reference_id,note,idempotency_key)
      values(w.user_id,'refund',w.amount,'withdrawal',w.id::text,'إرجاع سحب مرفوض #'||w.id,'withdrawal-refund:'||w.id)
      on conflict(idempotency_key) do nothing;
  end if;
  update public.withdrawals set status=p_status,note=p_note,reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
  insert into public.admin_log(admin_id,action,details) values(auth.uid(),'review_withdrawal',jsonb_build_object('id',p_id,'status',p_status));
end $$;

revoke all on public.provider_credentials from anon,authenticated;
revoke all on public.provider_jobs from anon,authenticated;
grant select on public.provider_jobs to authenticated;
commit;
