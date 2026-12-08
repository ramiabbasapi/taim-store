-- TAIM STORE · Phase 5: Currency + VIP foundation
-- Additive migration. Does not drop or truncate existing tables/data.
begin;

alter table public.profiles
  add column if not exists vip_level smallint not null default 1
    check (vip_level between 1 and 6),
  add column if not exists is_wholesale boolean not null default false;

alter table public.orders
  add column if not exists currency_code text not null default 'USD',
  add column if not exists exchange_rate_snapshot numeric(18,6) not null default 1,
  add column if not exists vip_level_snapshot smallint not null default 1,
  add column if not exists vip_discount_amount numeric(14,3) not null default 0,
  add column if not exists base_amount_usd numeric(14,6);

create table if not exists public.supported_currencies (
  code text primary key check (code in ('USD','SYP')),
  name_ar text not null,
  name_en text not null,
  enabled boolean not null default true,
  is_default boolean not null default false,
  minor_units smallint not null default 2 check (minor_units between 0 and 6),
  updated_at timestamptz not null default now()
);

create unique index if not exists supported_currencies_one_default
  on public.supported_currencies(is_default) where is_default;

create table if not exists public.exchange_rates (
  id bigserial primary key,
  base_currency text not null default 'USD' check (base_currency='USD'),
  quote_currency text not null check (quote_currency='SYP'),
  rate numeric(18,6) not null check (rate>0),
  effective_at timestamptz not null default now(),
  changed_by uuid references public.profiles(id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists exchange_rates_effective_idx
  on public.exchange_rates(effective_at desc, id desc);

create table if not exists public.vip_levels (
  level smallint primary key check (level between 1 and 6),
  name_ar text not null,
  name_en text not null,
  discount_percent numeric(5,2) not null default 0 check (discount_percent between 0 and 100),
  lifetime_spend_usd numeric(14,2) not null default 0 check (lifetime_spend_usd>=0),
  wholesale_only boolean not null default false,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.vip_product_exclusions (
  level smallint not null references public.vip_levels(level) on delete cascade,
  product_id int not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(level, product_id)
);

insert into public.supported_currencies(code,name_ar,name_en,enabled,is_default,minor_units)
values ('USD','دولار أمريكي','US Dollar',true,true,2),
       ('SYP','ليرة سورية','Syrian Pound',true,false,0)
on conflict (code) do nothing;

insert into public.exchange_rates(base_currency,quote_currency,rate,note)
select 'USD','SYP',12000,'Initial configurable reference rate'
where not exists(select 1 from public.exchange_rates);

insert into public.vip_levels(level,name_ar,name_en,discount_percent,lifetime_spend_usd,wholesale_only)
values
 (1,'VIP 1','VIP 1',0,0,false),
 (2,'VIP 2','VIP 2',1,100,false),
 (3,'VIP 3','VIP 3',2,500,false),
 (4,'VIP 4','VIP 4',3,1500,false),
 (5,'VIP 5','VIP 5',5,5000,false),
 (6,'VIP 6 تاجر جملة','VIP 6 Wholesale',0,0,true)
on conflict (level) do nothing;

alter table public.supported_currencies enable row level security;
alter table public.exchange_rates enable row level security;
alter table public.vip_levels enable row level security;
alter table public.vip_product_exclusions enable row level security;

drop policy if exists currency_read_enabled on public.supported_currencies;
create policy currency_read_enabled on public.supported_currencies
 for select to anon, authenticated using (enabled or public.has_permission('prices.manage'));
drop policy if exists currency_admin_all on public.supported_currencies;
create policy currency_admin_all on public.supported_currencies
 for all to authenticated using (public.has_permission('prices.manage'))
 with check (public.has_permission('prices.manage'));

drop policy if exists rates_read on public.exchange_rates;
create policy rates_read on public.exchange_rates for select to anon, authenticated using (true);
drop policy if exists rates_admin_read on public.exchange_rates;
create policy rates_admin_read on public.exchange_rates for all to authenticated
 using (public.has_permission('prices.manage')) with check (public.has_permission('prices.manage'));

drop policy if exists vip_levels_read on public.vip_levels;
create policy vip_levels_read on public.vip_levels for select to anon, authenticated
 using (enabled or public.has_permission('prices.manage'));
drop policy if exists vip_levels_admin on public.vip_levels;
create policy vip_levels_admin on public.vip_levels for all to authenticated
 using (public.has_permission('prices.manage')) with check (public.has_permission('prices.manage'));

drop policy if exists vip_exclusions_admin on public.vip_product_exclusions;
create policy vip_exclusions_admin on public.vip_product_exclusions for all to authenticated
 using (public.has_permission('prices.manage')) with check (public.has_permission('prices.manage'));

create or replace function public.admin_set_exchange_rate(p_rate numeric, p_note text default '')
returns bigint language plpgsql security definer set search_path=public as $$
declare rid bigint;
begin
 if not public.has_permission('prices.manage') then raise exception 'FORBIDDEN'; end if;
 if p_rate is null or p_rate<=0 or p_rate>1000000000 then raise exception 'BAD_RATE'; end if;
 insert into public.exchange_rates(base_currency,quote_currency,rate,changed_by,note)
 values('USD','SYP',round(p_rate,6),auth.uid(),left(coalesce(p_note,''),500))
 returning id into rid;
 insert into public.admin_log(admin_id,action,details)
 values(auth.uid(),'exchange_rate_changed',jsonb_build_object('rate',round(p_rate,6),'id',rid));
 return rid;
end $$;

create or replace function public.admin_save_vip_level(
 p_level smallint, p_discount numeric, p_spend numeric, p_enabled boolean
) returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.has_permission('prices.manage') then raise exception 'FORBIDDEN'; end if;
 if p_level not between 1 and 6 or p_discount not between 0 and 100 or p_spend<0 then
   raise exception 'BAD_VIP_CONFIG';
 end if;
 update public.vip_levels
 set discount_percent=p_discount, lifetime_spend_usd=p_spend,
     enabled=p_enabled, updated_at=now()
 where level=p_level and (p_level<>6 or wholesale_only=true);
 if not found then raise exception 'VIP_LEVEL_NOT_FOUND'; end if;
 insert into public.admin_log(admin_id,action,details)
 values(auth.uid(),'vip_level_updated',jsonb_build_object(
   'level',p_level,'discount_percent',p_discount,'lifetime_spend_usd',p_spend,'enabled',p_enabled));
end $$;


create or replace function public.admin_set_currency(p_code text, p_enabled boolean, p_default boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.has_permission('prices.manage') then raise exception 'FORBIDDEN'; end if;
 if p_code not in ('USD','SYP') then raise exception 'BAD_CURRENCY'; end if;
 if p_default and not p_enabled then raise exception 'DEFAULT_MUST_BE_ENABLED'; end if;
 if p_default then
   update public.supported_currencies set is_default=false, updated_at=now() where is_default=true;
 end if;
 update public.supported_currencies
 set enabled=p_enabled, is_default=p_default, updated_at=now()
 where code=p_code;
 if not found then raise exception 'CURRENCY_NOT_FOUND'; end if;
 if not exists(select 1 from public.supported_currencies where enabled and is_default) then
   update public.supported_currencies set enabled=true,is_default=true,updated_at=now() where code='USD';
 end if;
 insert into public.admin_log(admin_id,action,details)
 values(auth.uid(),'currency_updated',jsonb_build_object('code',p_code,'enabled',p_enabled,'default',p_default));
end $$;

-- Read-only server-side quote. The final checkout RPC must re-check all values under lock.
create or replace function public.quote_product_price(p_product int, p_currency text default 'USD')
returns table(base_usd numeric, vip_level smallint, discount_percent numeric,
              discount_usd numeric, final_usd numeric, exchange_rate numeric,
              final_local numeric, currency_code text)
language plpgsql security definer stable set search_path=public as $$
declare
 uid uuid:=auth.uid(); pr public.products; lv smallint:=1; pct numeric:=0;
 rate numeric:=1; enabled_currency boolean;
begin
 if uid is null then raise exception 'AUTH'; end if;
 select * into pr from public.products where id=p_product and active;
 if not found then raise exception 'NO_PRODUCT'; end if;
 select coalesce(profiles.vip_level,1) into lv from public.profiles where id=uid;
 select coalesce(v.discount_percent,0) into pct
 from public.vip_levels v where v.level=lv and v.enabled
   and (not v.wholesale_only or exists(select 1 from public.profiles p where p.id=uid and p.is_wholesale));
 if exists(select 1 from public.vip_product_exclusions x where x.level=lv and x.product_id=p_product) then pct:=0; end if;
 select c.enabled into enabled_currency from public.supported_currencies c where c.code=p_currency;
 if not coalesce(enabled_currency,false) then raise exception 'CURRENCY_DISABLED'; end if;
 if p_currency='SYP' then
   select e.rate into rate from public.exchange_rates e
   where e.base_currency='USD' and e.quote_currency='SYP'
   order by e.effective_at desc,e.id desc limit 1;
   if rate is null then raise exception 'EXCHANGE_RATE_MISSING'; end if;
 elsif p_currency<>'USD' then raise exception 'UNSUPPORTED_CURRENCY'; end if;
 base_usd:=pr.unit_price;
 vip_level:=lv;
 discount_percent:=pct;
 discount_usd:=round(base_usd*pct/100,6);
 final_usd:=round(base_usd-discount_usd,6);
 exchange_rate:=rate;
 final_local:=case when p_currency='SYP' then round(final_usd*rate,0) else final_usd end;
 currency_code:=p_currency;
 return next;
end $$;

revoke all on function public.admin_set_currency(text,boolean,boolean) from public, anon;
grant execute on function public.admin_set_currency(text,boolean,boolean) to authenticated;
revoke all on function public.admin_set_exchange_rate(numeric,text) from public, anon;
grant execute on function public.admin_set_exchange_rate(numeric,text) to authenticated;
revoke all on function public.admin_save_vip_level(smallint,numeric,numeric,boolean) from public, anon;
grant execute on function public.admin_save_vip_level(smallint,numeric,numeric,boolean) to authenticated;
revoke all on function public.quote_product_price(int,text) from public, anon;
grant execute on function public.quote_product_price(int,text) to authenticated;

insert into public.permissions(code,description)
values ('prices.manage','إدارة العملات وأسعار الصرف ومستويات VIP')
on conflict (code) do nothing;
insert into public.role_permissions(role_code,permission_code)
select 'super_admin','prices.manage'
where exists(select 1 from public.roles where code='super_admin')
on conflict do nothing;
insert into public.role_permissions(role_code,permission_code)
select 'admin','prices.manage'
where exists(select 1 from public.roles where code='admin')
on conflict do nothing;

commit;
