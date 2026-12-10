-- TAIM STORE — FRESH DATABASE INSTALL (PART 1 OF 3)
-- Apply parts 1, 2, and 3 in order to a BRAND-NEW EMPTY Supabase database only.
-- Never run these bundles on an existing database. Existing installations must
-- apply only missing numbered migrations after checking Supabase migration history.
-- Back up first; stop on the first SQL error. Individual numbered files remain canonical.

-- ===== SOURCE: 000_base_schema.sql =====
-- TAIM STORE · Supabase schema · شغّله مرة واحدة في SQL Editor
create table public.profiles(
 id uuid primary key references auth.users(id) on delete cascade,
 name text, email text,
 balance numeric(14,3) not null default 0 check (balance>=0),
 is_admin boolean not null default false,
 banned boolean not null default false,
 created_at timestamptz not null default now());
create table public.settings(key text primary key, value text not null default '');
create table public.categories(
 id serial primary key, parent_id int references public.categories(id) on delete restrict,
 title text not null, name text not null default '', emoji text default '🎮',
 c1 text default '#1d4ed8', c2 text default '#0ea5ff',
 sort int not null default 0, active boolean not null default true);
create table public.providers(
 id serial primary key, name text not null,
 code text not null unique check (code ~ '^[a-z0-9_]{2,30}$'),
 base_url text not null default '', notes text default '', active boolean not null default true);
create table public.products(
 id serial primary key, category_id int not null references public.categories(id) on delete restrict,
 name text not null, unit text not null default '',
 unit_price numeric(14,6) not null check (unit_price>0),
 min_qty int not null default 1 check (min_qty>0),
 max_qty int not null default 100000 check (max_qty>=min_qty),
 target_label text not null default 'ID', target_regex text not null default '^[0-9]{6,12}$',
 fulfillment text not null default 'manual' check (fulfillment in ('manual','api')),
 provider_id int references public.providers(id) on delete set null, provider_sku text,
 color text not null default '#2563eb', sort int not null default 0, active boolean not null default true);
create table public.topup_methods(
 id serial primary key, name text not null, head text not null default '', emoji text default '💳',
 currency text not null default 'SYP' check (currency in ('SYP','USD')),
 min_amount numeric(14,3) not null default 100 check (min_amount>0),
 account_info text not null default '', c1 text default '#1d4ed8', c2 text default '#38bdf8',
 sort int not null default 0, active boolean not null default true);
create table public.orders(
 id bigserial primary key, user_id uuid not null references public.profiles(id),
 product_id int references public.products(id) on delete set null,
 product_name text not null, target text not null check (char_length(target)<=64),
 qty int not null check (qty>0), price numeric(14,3) not null,
 status text not null default 'processing' check (status in ('queued','sending','processing','done','rejected')),
 provider_ref text, error text, note text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.topups(
 id bigserial primary key, user_id uuid not null references public.profiles(id),
 method_id int not null references public.topup_methods(id), method_name text not null,
 txn text not null check (txn ~ '^[A-Za-z0-9]{6,40}$'),
 amount numeric(14,3) not null check (amount>0), credit numeric(14,3) not null,
 image_path text, status text not null default 'pending' check (status in ('pending','approved','rejected')),
 note text, created_at timestamptz not null default now());
create unique index topups_txn_uq on public.topups(method_id, lower(txn));
create table public.ledger(
 id bigserial primary key, user_id uuid not null references public.profiles(id),
 kind text not null, amount numeric(14,3) not null, note text, created_at timestamptz not null default now());
create table public.admin_log(
 id bigserial primary key, admin_id uuid, action text not null, details jsonb, created_at timestamptz not null default now());
create index on public.orders(user_id, created_at desc);
create index on public.orders(status);
create index on public.topups(status);
create index on public.ledger(user_id, created_at desc);

-- ===== helpers =====
create function public.is_admin() returns boolean language sql security definer stable set search_path=public as
$$ select coalesce((select is_admin from public.profiles where id=auth.uid()),false) $$;

create function public.new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.profiles(id,name,email)
 values(new.id, left(coalesce(new.raw_user_meta_data->>'name',new.raw_user_meta_data->>'full_name',''),60), new.email);
 return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.new_user();

create function public.log_admin(a text, d jsonb) returns void language sql security definer set search_path=public as
$$ insert into public.admin_log(admin_id,action,details) values(auth.uid(),a,d) $$;

-- ===== RLS =====
alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.categories enable row level security;
alter table public.providers enable row level security;
alter table public.products enable row level security;
alter table public.topup_methods enable row level security;
alter table public.orders enable row level security;
alter table public.topups enable row level security;
alter table public.ledger enable row level security;
alter table public.admin_log enable row level security;

create policy profiles_sel on public.profiles for select using (id=auth.uid() or public.is_admin());
create policy settings_sel on public.settings for select using (true);
create policy settings_adm on public.settings for all using (public.is_admin()) with check (public.is_admin());
create policy cat_sel on public.categories for select using (active or public.is_admin());
create policy cat_adm on public.categories for all using (public.is_admin()) with check (public.is_admin());
create policy prod_sel on public.products for select using (active or public.is_admin());
create policy prod_adm on public.products for all using (public.is_admin()) with check (public.is_admin());
create policy meth_sel on public.topup_methods for select to authenticated using (active or public.is_admin());
create policy meth_adm on public.topup_methods for all using (public.is_admin()) with check (public.is_admin());
create policy prov_adm on public.providers for all using (public.is_admin()) with check (public.is_admin());
create policy ord_sel on public.orders for select using (user_id=auth.uid() or public.is_admin());
create policy top_sel on public.topups for select using (user_id=auth.uid() or public.is_admin());
create policy led_sel on public.ledger for select using (user_id=auth.uid() or public.is_admin());
create policy log_sel on public.admin_log for select using (public.is_admin());

-- الأرصدة والطلبات والدفعات تتغير فقط عبر الدوال أدناه
revoke insert, update, delete on public.profiles, public.orders, public.topups, public.ledger, public.admin_log from anon, authenticated;

-- ===== دوال الزبون =====
create function public.place_order(p_product int, p_target text, p_qty int) returns bigint
language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); pf public.profiles; pr public.products; cost numeric(14,3); oid bigint; st text;
begin
 if uid is null then raise exception 'AUTH'; end if;
 select * into pf from public.profiles where id=uid for update;
 if not found then raise exception 'AUTH'; end if;
 if pf.banned then raise exception 'BANNED'; end if;
 if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin then raise exception 'MAINT'; end if;
 select * into pr from public.products where id=p_product and active;
 if not found then raise exception 'NO_PRODUCT'; end if;
 if p_target is null or char_length(p_target)>64 or p_target !~ pr.target_regex then raise exception 'BAD_TARGET'; end if;
 if p_qty is null or p_qty<pr.min_qty or p_qty>pr.max_qty then raise exception 'BAD_QTY'; end if;
 if (select count(*) from public.orders where user_id=uid and created_at>now()-interval '1 minute')>=10 then raise exception 'RATE'; end if;
 cost:=round(p_qty*pr.unit_price,3);
 if pf.balance<cost then raise exception 'LOW_BALANCE'; end if;
 update public.profiles set balance=balance-cost where id=uid;
 st:=case when pr.fulfillment='api' and exists(select 1 from public.providers where id=pr.provider_id and active) then 'queued' else 'processing' end;
 insert into public.orders(user_id,product_id,product_name,target,qty,price,status)
 values(uid,pr.id,pr.name,p_target,p_qty,cost,st) returning id into oid;
 insert into public.ledger(user_id,kind,amount,note) values(uid,'order',-cost,'طلب #'||oid||' · '||pr.name);
 return oid;
end $$;

create function public.submit_topup(p_method int, p_txn text, p_amount numeric, p_image text) returns bigint
language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); pf public.profiles; m public.topup_methods; tid bigint; cr numeric(14,3); rate numeric;
begin
 if uid is null then raise exception 'AUTH'; end if;
 select * into pf from public.profiles where id=uid;
 if not found then raise exception 'AUTH'; end if;
 if pf.banned then raise exception 'BANNED'; end if;
 if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin then raise exception 'MAINT'; end if;
 select * into m from public.topup_methods where id=p_method and active;
 if not found then raise exception 'NO_METHOD'; end if;
 if p_txn is null or p_txn !~ '^[A-Za-z0-9]{6,40}$' then raise exception 'BAD_TXN'; end if;
 if p_amount is null or p_amount<m.min_amount or p_amount>1000000 then raise exception 'BAD_AMOUNT'; end if;
 if p_image is not null and p_image not like uid::text||'/%' then raise exception 'BAD_IMAGE'; end if;
 if (select count(*) from public.topups where user_id=uid and status='pending')>=5 then raise exception 'TOO_MANY_PENDING'; end if;
 rate:=case when m.currency='USD' then coalesce((select value::numeric from public.settings where key='usd_rate'),0) else 1 end;
 if rate<=0 then raise exception 'BAD_AMOUNT'; end if;
 cr:=round(p_amount*rate,3);
 begin
  insert into public.topups(user_id,method_id,method_name,txn,amount,credit,image_path)
  values(uid,m.id,m.name,p_txn,p_amount,cr,p_image) returning id into tid;
 exception when unique_violation then raise exception 'DUP_TXN';
 end;
 return tid;
end $$;

-- ===== دوال الإدارة =====
create function public.admin_review_topup(p_id bigint, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path=public as $$
declare t public.topups;
begin
 if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
 select * into t from public.topups where id=p_id and status='pending' for update;
 if not found then raise exception 'NOT_PENDING'; end if;
 if p_ok then
  update public.topups set status='approved', note=p_note where id=p_id;
  update public.profiles set balance=balance+t.credit where id=t.user_id;
  insert into public.ledger(user_id,kind,amount,note) values(t.user_id,'topup',t.credit,'شحن عبر '||t.method_name||' #'||t.id);
 else
  update public.topups set status='rejected', note=p_note where id=p_id;
 end if;
 perform public.log_admin('review_topup', jsonb_build_object('id',p_id,'ok',p_ok,'credit',t.credit));
end $$;

create function public.admin_set_order(p_id bigint, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path=public as $$
declare o public.orders;
begin
 if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
 if p_status not in ('done','rejected') then raise exception 'BAD_STATUS'; end if;
 select * into o from public.orders where id=p_id and status in ('queued','processing') for update;
 if not found then raise exception 'NOT_OPEN'; end if;
 update public.orders set status=p_status, note=p_note, updated_at=now() where id=p_id;
 if p_status='rejected' then
  update public.profiles set balance=balance+o.price where id=o.user_id;
  insert into public.ledger(user_id,kind,amount,note) values(o.user_id,'refund',o.price,'استرجاع طلب #'||o.id);
 end if;
 perform public.log_admin('set_order', jsonb_build_object('id',p_id,'status',p_status));
end $$;

create function public.admin_adjust_balance(p_user uuid, p_amount numeric, p_note text) returns void
language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
 if p_amount is null or p_amount=0 or abs(p_amount)>1000000 then raise exception 'BAD_AMOUNT'; end if;
 update public.profiles set balance=balance+p_amount where id=p_user;
 if not found then raise exception 'NO_USER'; end if;
 insert into public.ledger(user_id,kind,amount,note) values(p_user,'adjust',p_amount,coalesce(nullif(p_note,''),'تعديل من الإدارة'));
 perform public.log_admin('adjust_balance', jsonb_build_object('user',p_user,'amount',p_amount,'note',p_note));
end $$;

create function public.admin_set_user(p_user uuid, p_banned boolean, p_admin boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
 if p_user=auth.uid() and (p_banned or not p_admin) then raise exception 'SELF'; end if;
 update public.profiles set banned=p_banned, is_admin=p_admin where id=p_user;
 perform public.log_admin('set_user', jsonb_build_object('user',p_user,'banned',p_banned,'admin',p_admin));
end $$;

create function public.admin_stats() returns jsonb language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
 return jsonb_build_object(
  'users',(select count(*) from public.profiles),
  'pending_topups',(select count(*) from public.topups where status='pending'),
  'open_orders',(select count(*) from public.orders where status in ('queued','sending','processing')),
  'sales_today',coalesce((select sum(price) from public.orders where status<>'rejected' and created_at>=date_trunc('day',now())),0),
  'sales_30d',coalesce((select sum(price) from public.orders where status<>'rejected' and created_at>now()-interval '30 days'),0),
  'balances',coalesce((select sum(balance) from public.profiles),0));
end $$;

-- ===== صلاحيات الدوال =====
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.place_order(int,text,int) to authenticated;
grant execute on function public.submit_topup(int,text,numeric,text) to authenticated;
grant execute on function public.admin_review_topup(bigint,boolean,text) to authenticated;
grant execute on function public.admin_set_order(bigint,text,text) to authenticated;
grant execute on function public.admin_adjust_balance(uuid,numeric,text) to authenticated;
grant execute on function public.admin_set_user(uuid,boolean,boolean) to authenticated;
grant execute on function public.admin_stats() to authenticated;

-- ===== تخزين صور الإشعارات (خاص) =====
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('receipts','receipts',false,5242880,array['image/jpeg','image/png','image/webp']) on conflict (id) do nothing;
create policy receipts_up on storage.objects for insert to authenticated
 with check (bucket_id='receipts' and (storage.foldername(name))[1]=auth.uid()::text);
create policy receipts_rd on storage.objects for select to authenticated
 using (bucket_id='receipts' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_admin()));

-- ===== بيانات أولية (عدّلها من لوحة الإدارة) =====
insert into public.settings(key,value) values
 ('store_name','TAIM STORE'),('usd_rate','120'),('announcement',''),('maintenance','0'),('whatsapp',''),('telegram','');
insert into public.categories(title,name,emoji,c1,c2,sort) values
 ('الألعاب','شحن ألعاب','🎮','#1d4ed8','#0ea5ff',1),
 ('الشات والتطبيقات','شحن تطبيقات','💬','#7c3aed','#ec4899',2),
 ('الأرصدة والاتصالات','الأرصدة والاتصالات','📱','#b45309','#f59e0b',3),
 ('فواتير الإنترنت','فواتير الإنترنت','🌐','#0f766e','#14b8a6',4),
 ('اشتراكات الشاشة','اشتراك شاشة','📺','#be123c','#fb7185',5),
 ('الدفع الإلكتروني','الدفع الإلكتروني','💳','#4338ca','#38bdf8',6);
insert into public.products(category_id,name,unit,unit_price,min_qty,max_qty,color,target_label,target_regex) values
 (1,'ببجي موبايل','UC',0.0184,60,100000,'#f59e0b','ID','^[0-9]{6,12}$'),
 (1,'فري فاير','ماسة',0.0141,100,100000,'#ef4444','ID','^[0-9]{6,12}$'),
 (1,'كول أوف ديوتي موبايل','CP',0.0176,80,100000,'#16a34a','ID','^[0-9]{6,20}$'),
 (1,'موبايل ليجندز','ماسة',0.0165,86,100000,'#2563eb','ID','^[0-9]{6,12}$'),
 (2,'تيك توك','عملة',0.0150,70,100000,'#06b6d4','اسم المستخدم','^[A-Za-z0-9._]{2,30}$'),
 (2,'بيغو لايف','ألماسة',0.0120,50,100000,'#8b5cf6','ID','^[0-9]{6,12}$'),
 (3,'رصيد سيريتل','ل.س',1.03,100,500000,'#dc2626','رقم الهاتف','^09[0-9]{8}$'),
 (3,'رصيد MTN','ل.س',1.03,100,500000,'#eab308','رقم الهاتف','^09[0-9]{8}$'),
 (4,'فاتورة ADSL','ل.س',1.01,100,500000,'#0ea5e9','رقم الاشتراك','^[0-9A-Za-z]{4,20}$'),
 (5,'اشتراك نتفلكس','شهر',1800,1,12,'#be123c','البريد الإلكتروني','^[^@ ]+@[^@ ]+\.[^@ ]+$'),
 (6,'بطاقة آيتيونز','$',125,5,500,'#a855f7','البريد الإلكتروني','^[^@ ]+@[^@ ]+\.[^@ ]+$'),
 (6,'بطاقة جوجل بلاي','$',125,5,500,'#16a34a','البريد الإلكتروني','^[^@ ]+@[^@ ]+\.[^@ ]+$');
insert into public.topup_methods(name,head,emoji,currency,min_amount,account_info,c1,c2,sort) values
 ('شام كاش (ليرة سورية)','إيداع شام كاش','🟦','SYP',100,'ضع هنا رقم حسابك','#1d4ed8','#38bdf8',1),
 ('شام كاش (دولار)','إيداع شام كاش دولار','💵','USD',1,'ضع هنا رقم حسابك','#0f766e','#38bdf8',2),
 ('سيريتل كاش','سيريتل كاش','📲','SYP',100,'ضع هنا رقم حسابك','#b91c1c','#f87171',3),
 ('USDT BEP20','USDT','🪙','USD',1,'ضع هنا عنوان المحفظة','#047857','#34d399',4),
 ('إيداع نقدًا (ليرة سورية)','إيداع نقدًا','🏦','SYP',100,'ضع هنا عنوان المكتب','#4338ca','#818cf8',5),
 ('Binance Pay','Binance','🔶','USD',1,'ضع هنا معرّف Binance','#a16207','#facc15',6),
 ('Cwallet','Cwallet','👛','USD',1,'ضع هنا معرّف Cwallet','#166534','#4ade80',7);

-- ===== أول أدمن: بعد أن تسجّل حسابك في الموقع شغّل هذا السطر مع بريدك =====
-- update public.profiles set is_admin=true where email='YOUR_EMAIL@example.com';


-- ===== SOURCE: 001_full_migration.sql =====
-- =====================================================================
-- TAIM STORE · ملف الترقية الشامل (idempotent)
-- يمكن تشغيله أكثر من مرة في Supabase SQL Editor.
-- قاعدة: ما هو موجود يُتجاهل (if not exists / on conflict do nothing)،
--        وما هو ناقص يُضاف. لا يحذف أي بيانات موجودة.
-- =====================================================================
begin;

-- 0) دوال مساعدة عامة
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path=public as $$
begin new.updated_at := now(); return new; end $$;

-- دفتر القيود غير قابل للتعديل أو الحذف
create or replace function public.prevent_ledger_mutation() returns trigger
language plpgsql set search_path=public as $$
begin raise exception 'LEDGER_IMMUTABLE: القيود المالية لا تُعدَّل ولا تُحذف'; end $$;

-- 1) الأدوار والصلاحيات (RBAC)
create table if not exists public.roles(
  code text primary key check (code ~ '^[a-z_]{3,30}$'),
  name_ar text not null, name_en text not null,
  is_system boolean not null default true,
  created_at timestamptz not null default now());

create table if not exists public.permissions(
  code text primary key check (code ~ '^[a-z_.]{3,60}$'),
  description text not null default '');

create table if not exists public.role_permissions(
  role_code text not null references public.roles(code) on delete cascade,
  permission_code text not null references public.permissions(code) on delete cascade,
  primary key(role_code, permission_code));

create table if not exists public.user_roles(
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_code text not null references public.roles(code) on delete cascade,
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key(user_id, role_code));
create index if not exists user_roles_role_idx on public.user_roles(role_code);

-- المدير العام (is_admin) يملك كل الصلاحيات؛ غيره حسب أدواره
create or replace function public.has_permission(p text) returns boolean
language sql security definer stable set search_path=public as $$
  select exists(select 1 from public.profiles pr where pr.id=auth.uid() and pr.is_admin and not pr.banned)
  or exists(
    select 1 from public.user_roles ur
    join public.role_permissions rp on rp.role_code=ur.role_code
    join public.profiles pr on pr.id=ur.user_id
    where ur.user_id=auth.uid() and rp.permission_code=p and not pr.banned)
$$;

-- 2) تعديلات الجداول الأصلية (أعمدة ناقصة فقط)
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists preferred_language text not null default 'ar'
  check (preferred_language in ('ar','en'));
alter table public.profiles add column if not exists preferred_theme text not null default 'system'
  check (preferred_theme in ('light','dark','system'));
alter table public.profiles add column if not exists frozen boolean not null default false;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

alter table public.categories add column if not exists title_en text not null default '';
alter table public.categories add column if not exists slug text unique;
alter table public.categories add column if not exists description_ar text not null default '';
alter table public.categories add column if not exists description_en text not null default '';
alter table public.categories add column if not exists updated_at timestamptz not null default now();

-- المزودون: لا تُخزَّن أسرار هنا؛ secret_ref = اسم متغير البيئة فقط
alter table public.providers add column if not exists service_type text not null default 'game_topup'
  check (service_type in ('game_topup','app_subscription','bill_payment','gift_card','other'));
alter table public.providers add column if not exists auth_type text not null default 'bearer'
  check (auth_type in ('none','bearer','api_key_header','basic','hmac'));
alter table public.providers add column if not exists secret_ref text;
alter table public.providers add column if not exists webhook_secret_ref text;
alter table public.providers add column if not exists headers_config jsonb not null default '{}'::jsonb;
alter table public.providers add column if not exists request_config jsonb not null default '{}'::jsonb;
alter table public.providers add column if not exists response_config jsonb not null default '{}'::jsonb;
alter table public.providers add column if not exists mode text not null default 'sandbox'
  check (mode in ('sandbox','live'));
alter table public.providers add column if not exists connection_status text not null default 'untested'
  check (connection_status in ('untested','ok','failed'));
alter table public.providers add column if not exists last_checked_at timestamptz;
alter table public.providers add column if not exists last_error text;
alter table public.providers add column if not exists updated_at timestamptz not null default now();

alter table public.topup_methods add column if not exists name_en text not null default '';
alter table public.topup_methods add column if not exists head_en text not null default '';
alter table public.topup_methods add column if not exists fee_percent numeric(6,3) not null default 0
  check (fee_percent>=0 and fee_percent<=100);
alter table public.topup_methods add column if not exists max_amount numeric(14,3)
  check (max_amount is null or max_amount>0);
alter table public.topup_methods add column if not exists instructions_ar text not null default '';
alter table public.topup_methods add column if not exists instructions_en text not null default '';
alter table public.topup_methods add column if not exists payment_mode text not null default 'manual'
  check (payment_mode in ('manual','automatic'));
alter table public.topup_methods add column if not exists integration_code text;
alter table public.topup_methods add column if not exists updated_at timestamptz not null default now();

alter table public.products add column if not exists name_en text not null default '';
alter table public.products add column if not exists description_ar text not null default '';
alter table public.products add column if not exists description_en text not null default '';
alter table public.products add column if not exists cost_price numeric(14,6) not null default 0 check (cost_price>=0);
alter table public.products add column if not exists profit_margin_pct numeric(6,2) not null default 0 check (profit_margin_pct>=0);
alter table public.products add column if not exists is_featured boolean not null default false;
alter table public.products add column if not exists is_archived boolean not null default false;
alter table public.products add column if not exists delivery_days int not null default 0 check (delivery_days>=0);
alter table public.products add column if not exists requirements_ar text not null default '';
alter table public.products add column if not exists requirements_en text not null default '';
alter table public.products add column if not exists delivery_type text not null default 'manual'
  check (delivery_type in ('manual','api','stock_codes','staff'));
alter table public.products add column if not exists provider_product_id bigint;
alter table public.products add column if not exists updated_at timestamptz not null default now();

alter table public.orders add column if not exists order_no text unique;
alter table public.orders add column if not exists cost numeric(14,3) not null default 0 check (cost>=0);
alter table public.orders add column if not exists profit numeric(14,3) not null default 0;
alter table public.orders add column if not exists payment_method text not null default 'wallet';
alter table public.orders add column if not exists recipient jsonb not null default '{}'::jsonb;
alter table public.orders add column if not exists idempotency_key text unique;
alter table public.orders add column if not exists retry_count int not null default 0 check (retry_count>=0);
alter table public.orders add column if not exists last_error text;
alter table public.orders add column if not exists delivery_type text;
alter table public.orders add column if not exists variant_id bigint;
alter table public.orders add column if not exists provider_id int references public.providers(id) on delete set null;
alter table public.orders add column if not exists fulfilled_at timestamptz;

-- توسيع حالات الطلب: القيم الجديدة + القيم القديمة للتوافق
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in (
  'pending','awaiting_payment','paid','processing','completed','failed','cancelled','refunded',
  'queued','sending','done','rejected'));

alter table public.ledger add column if not exists balance_after numeric(14,3);
alter table public.ledger add column if not exists reference_type text;
alter table public.ledger add column if not exists reference_id text;
alter table public.ledger add column if not exists idempotency_key text unique;

-- 3) المنتجات: الباقات والمزودون والأكواد
create table if not exists public.product_variants(
  id bigserial primary key,
  product_id int not null references public.products(id) on delete cascade,
  name_ar text not null, name_en text not null default '',
  amount numeric(14,3) not null default 0 check (amount>=0),
  price numeric(14,3) not null check (price>0),
  cost_price numeric(14,3) not null default 0 check (cost_price>=0),
  provider_sku text,
  provider_product_id bigint,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create index if not exists product_variants_product_idx on public.product_variants(product_id, sort);

create table if not exists public.provider_products(
  id bigserial primary key,
  provider_id int not null references public.providers(id) on delete cascade,
  external_sku text not null,
  external_name text not null default '',
  cost_price numeric(14,3) check (cost_price is null or cost_price>=0),
  currency text not null default 'USD',
  active boolean not null default true,
  raw_meta jsonb not null default '{}'::jsonb,
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique(provider_id, external_sku));

do $$ begin
  if not exists (select 1 from pg_constraint where conname='products_provider_product_fk') then
    alter table public.products add constraint products_provider_product_fk
      foreign key (provider_product_id) references public.provider_products(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname='product_variants_provider_product_fk') then
    alter table public.product_variants add constraint product_variants_provider_product_fk
      foreign key (provider_product_id) references public.provider_products(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname='orders_variant_fk') then
    alter table public.orders add constraint orders_variant_fk
      foreign key (variant_id) references public.product_variants(id) on delete set null;
  end if;
end $$;

create table if not exists public.provider_logs(
  id bigserial primary key,
  provider_id int references public.providers(id) on delete set null,
  order_id bigint references public.orders(id) on delete set null,
  action text not null check (action in ('test_connection','place_order','check_status','sync_products','webhook')),
  ok boolean not null default false,
  http_status int,
  duration_ms int check (duration_ms is null or duration_ms>=0),
  request_summary jsonb not null default '{}'::jsonb,
  response_summary jsonb not null default '{}'::jsonb,
  error text,
  created_at timestamptz not null default now());
create index if not exists provider_logs_provider_idx on public.provider_logs(provider_id, created_at desc);
create index if not exists provider_logs_order_idx on public.provider_logs(order_id);

create table if not exists public.provider_webhook_events(
  id bigserial primary key,
  provider_id int not null references public.providers(id) on delete cascade,
  event_id text not null,
  signature_ok boolean not null default false,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  unique(provider_id, event_id));

create table if not exists public.digital_codes(
  id bigserial primary key,
  product_id int not null references public.products(id) on delete cascade,
  variant_id bigint references public.product_variants(id) on delete set null,
  code_value text not null check (char_length(code_value) between 4 and 500),
  status text not null default 'available' check (status in ('available','reserved','sold','void')),
  order_id bigint references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  sold_at timestamptz);
create unique index if not exists digital_codes_value_uq on public.digital_codes(product_id, code_value);
create index if not exists digital_codes_avail_idx on public.digital_codes(product_id, variant_id, status);

-- حجز كود رقمي بشكل ذري (يُستدعى من الخادم فقط بمفتاح service_role)
create or replace function public.reserve_digital_code(p_product int, p_variant bigint, p_order bigint)
returns bigint language plpgsql security definer set search_path=public as $$
declare cid bigint;
begin
  select id into cid from public.digital_codes
   where product_id=p_product and status='available' and variant_id is not distinct from p_variant
   order by id limit 1 for update skip locked;
  if cid is null then return null; end if;
  update public.digital_codes set status='reserved', order_id=p_order where id=cid;
  return cid;
end $$;

-- 4) الطلبات: العناصر، سجل الحالات، الدفعات
create table if not exists public.order_items(
  id bigserial primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  product_id int references public.products(id) on delete set null,
  variant_id bigint references public.product_variants(id) on delete set null,
  product_name text not null,
  qty int not null check (qty>0),
  unit_price numeric(14,6) not null check (unit_price>=0),
  total numeric(14,3) not null check (total>=0),
  created_at timestamptz not null default now());
create index if not exists order_items_order_idx on public.order_items(order_id);

-- تعبئة العناصر للطلبات القديمة (آمنة عند إعادة التشغيل)
insert into public.order_items(order_id,product_id,product_name,qty,unit_price,total)
select o.id,o.product_id,o.product_name,o.qty,round(o.price/o.qty,6),o.price
from public.orders o
where not exists(select 1 from public.order_items oi where oi.order_id=o.id);

update public.orders set order_no='TS-'||lpad(id::text,8,'0') where order_no is null;

create table if not exists public.order_status_history(
  id bigserial primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  changed_by uuid references public.profiles(id) on delete set null,
  note text,
  created_at timestamptz not null default now());
create index if not exists osh_order_idx on public.order_status_history(order_id, created_at);

create or replace function public.trg_fill_order_no() returns trigger
language plpgsql set search_path=public as $$
begin new.order_no := coalesce(new.order_no,'TS-'||lpad(new.id::text,8,'0')); return new; end $$;
drop trigger if exists orders_fill_no on public.orders;
create trigger orders_fill_no before insert on public.orders
  for each row execute function public.trg_fill_order_no();

-- سجل تغيّر الحالة تلقائياً (لا يمكن للعميل التلاعب به)
create or replace function public.trg_order_status_history() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if tg_op='INSERT' then
    insert into public.order_status_history(order_id,from_status,to_status,changed_by,note)
    values(new.id,null,new.status,auth.uid(),'created');
  elsif new.status is distinct from old.status then
    insert into public.order_status_history(order_id,from_status,to_status,changed_by,note)
    values(new.id,old.status,new.status,auth.uid(),new.note);
  end if;
  return new;
end $$;
drop trigger if exists orders_status_history on public.orders;
create trigger orders_status_history after insert or update of status on public.orders
  for each row execute function public.trg_order_status_history();

insert into public.order_status_history(order_id,from_status,to_status,note)
select o.id,null,o.status,'backfill'
from public.orders o
where not exists(select 1 from public.order_status_history h where h.order_id=o.id);

create table if not exists public.payments(
  id bigserial primary key,
  order_id bigint references public.orders(id) on delete set null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  method text not null default 'wallet' check (method in
    ('wallet','manual_transfer','sham_cash','syriatel_cash','binance_pay','bank_transfer','digital_card','cwallet','other')),
  amount numeric(14,3) not null check (amount>0),
  status text not null default 'pending' check (status in ('pending','awaiting_payment','paid','failed','refunded')),
  provider_ref text unique,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create index if not exists payments_user_idx on public.payments(user_id, created_at desc);
create index if not exists payments_order_idx on public.payments(order_id);

-- 5) المحفظة: السحب ودفتر القيود غير القابل للتعديل
create table if not exists public.withdrawals(
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount numeric(14,3) not null check (amount>0),
  method text not null,
  account_info text not null check (char_length(account_info) between 3 and 300),
  status text not null default 'pending' check (status in ('pending','approved','rejected','paid')),
  note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now());
create index if not exists withdrawals_status_idx on public.withdrawals(status, created_at);
create index if not exists withdrawals_user_idx on public.withdrawals(user_id, created_at desc);

drop trigger if exists ledger_no_update on public.ledger;
create trigger ledger_no_update before update or delete on public.ledger
  for each row execute function public.prevent_ledger_mutation();

create or replace view public.wallets with (security_invoker=true) as
  select id as user_id, balance, updated_at from public.profiles;

-- طلب سحب: يخصم الرصيد ويسجل القيد في المعاملة نفسها
create or replace function public.request_withdrawal(p_amount numeric, p_method text, p_account text)
returns bigint language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); pf public.profiles; wid bigint;
begin
  if uid is null then raise exception 'AUTH'; end if;
  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or pf.frozen then raise exception 'BANNED'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'BAD_AMOUNT'; end if;
  if pf.balance<p_amount then raise exception 'LOW_BALANCE'; end if;
  if (select count(*) from public.withdrawals where user_id=uid and status='pending')>=3 then raise exception 'TOO_MANY_PENDING'; end if;
  update public.profiles set balance=balance-p_amount where id=uid;
  insert into public.withdrawals(user_id,amount,method,account_info)
    values(uid,p_amount,p_method,p_account) returning id into wid;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note)
    values(uid,'withdrawal',-p_amount,pf.balance-p_amount,'withdrawal',wid::text,'طلب سحب #'||wid);
  return wid;
end $$;

-- مراجعة السحب: paid = تم التحويل، rejected = إرجاع المبلغ عبر قيد عكسي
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
    insert into public.ledger(user_id,kind,amount,reference_type,reference_id,note)
      values(w.user_id,'refund',w.amount,'withdrawal',w.id::text,'إرجاع سحب مرفوض #'||w.id);
  end if;
  update public.withdrawals set status=p_status, note=p_note, reviewed_by=auth.uid(), reviewed_at=now() where id=p_id;
  insert into public.admin_log(admin_id,action,details)
    values(auth.uid(),'review_withdrawal',jsonb_build_object('id',p_id,'status',p_status));
end $$;

-- 6) الدعم الفني والإشعارات والمفضلة
create table if not exists public.support_tickets(
  id bigserial primary key,
  ticket_no text unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null check (char_length(subject) between 3 and 200),
  category text not null default 'general' check (category in ('general','order','payment','wallet','account','technical')),
  status text not null default 'open' check (status in ('open','in_progress','waiting_user','resolved','archived')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  order_id bigint references public.orders(id) on delete set null,
  assigned_to uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
create index if not exists support_tickets_user_idx on public.support_tickets(user_id, created_at desc);
create index if not exists support_tickets_status_idx on public.support_tickets(status, priority);

create table if not exists public.support_messages(
  id bigserial primary key,
  ticket_id bigint not null references public.support_tickets(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  is_staff boolean not null default false,
  is_internal boolean not null default false,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now());
create index if not exists support_messages_ticket_idx on public.support_messages(ticket_id, created_at);

create or replace function public.trg_fill_ticket_no() returns trigger
language plpgsql set search_path=public as $$
begin new.ticket_no := coalesce(new.ticket_no,'TK-'||lpad(new.id::text,7,'0')); return new; end $$;
drop trigger if exists tickets_fill_no on public.support_tickets;
create trigger tickets_fill_no before insert on public.support_tickets
  for each row execute function public.trg_fill_ticket_no();

drop trigger if exists support_tickets_updated on public.support_tickets;
create trigger support_tickets_updated before update on public.support_tickets
  for each row execute function public.set_updated_at();

create table if not exists public.notifications(
  id bigserial primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  kind text not null default 'info' check (kind in
    ('info','order','deposit','withdrawal','debit','failure','success','admin','announcement')),
  title_ar text not null, title_en text not null default '',
  body_ar text not null default '', body_en text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now());
create index if not exists notifications_user_idx on public.notifications(user_id, created_at desc);

create table if not exists public.favorites(
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id int not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id, product_id));

-- 7) المحتوى (CMS) والعروض والأسئلة الشائعة
create table if not exists public.banners(
  id bigserial primary key,
  title_ar text not null default '', title_en text not null default '',
  subtitle_ar text not null default '', subtitle_en text not null default '',
  image_url text, link text,
  sort int not null default 0,
  active boolean not null default true,
  starts_at timestamptz, ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());

create table if not exists public.pages(
  id bigserial primary key,
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  title_ar text not null default '', title_en text not null default '',
  body_ar text not null default '', body_en text not null default '',
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());

create table if not exists public.faqs(
  id bigserial primary key,
  question_ar text not null, question_en text not null default '',
  answer_ar text not null, answer_en text not null default '',
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());

drop trigger if exists banners_updated on public.banners;
create trigger banners_updated before update on public.banners
  for each row execute function public.set_updated_at();
drop trigger if exists pages_updated on public.pages;
create trigger pages_updated before update on public.pages
  for each row execute function public.set_updated_at();
drop trigger if exists faqs_updated on public.faqs;
create trigger faqs_updated before update on public.faqs
  for each row execute function public.set_updated_at();
drop trigger if exists product_variants_updated on public.product_variants;
create trigger product_variants_updated before update on public.product_variants
  for each row execute function public.set_updated_at();

create table if not exists public.coupons(
  id bigserial primary key,
  code text not null unique check (code ~ '^[A-Z0-9_-]{3,32}$'),
  kind text not null check (kind in ('percent','fixed')),
  value numeric(14,3) not null check (value>0),
  min_order numeric(14,3) not null default 0 check (min_order>=0),
  max_uses int check (max_uses is null or max_uses>0),
  used_count int not null default 0 check (used_count>=0),
  starts_at timestamptz, ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (kind<>'percent' or value<=100));

create table if not exists public.discounts(
  id bigserial primary key,
  product_id int not null references public.products(id) on delete cascade,
  percent numeric(5,2) not null check (percent>0 and percent<=100),
  starts_at timestamptz, ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now());

-- 8) السجلات وملاحظات الإدارة
create table if not exists public.system_logs(
  id bigserial primary key,
  level text not null check (level in ('debug','info','warn','error','critical')),
  source text not null,
  message text not null,
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now());
create index if not exists system_logs_level_idx on public.system_logs(level, created_at desc);

create table if not exists public.admin_notes(
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  note text not null check (char_length(note) between 1 and 2000),
  created_at timestamptz not null default now());
create index if not exists admin_notes_user_idx on public.admin_notes(user_id, created_at desc);

-- 9) تفعيل RLS على كل الجداول الجديدة
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;
alter table public.product_variants enable row level security;
alter table public.provider_products enable row level security;
alter table public.provider_logs enable row level security;
alter table public.provider_webhook_events enable row level security;
alter table public.digital_codes enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payments enable row level security;
alter table public.withdrawals enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.notifications enable row level security;
alter table public.favorites enable row level security;
alter table public.banners enable row level security;
alter table public.pages enable row level security;
alter table public.faqs enable row level security;
alter table public.coupons enable row level security;
alter table public.discounts enable row level security;
alter table public.system_logs enable row level security;
alter table public.admin_notes enable row level security;

-- 10) الصلاحيات على مستوى الجداول (Supabase تمنح anon/authenticated افتراضياً)
revoke all on public.roles, public.permissions, public.role_permissions, public.user_roles,
  public.product_variants, public.provider_products, public.provider_logs, public.provider_webhook_events,
  public.digital_codes, public.order_items, public.order_status_history, public.payments, public.withdrawals,
  public.support_tickets, public.support_messages, public.notifications, public.favorites,
  public.banners, public.pages, public.faqs, public.coupons, public.discounts,
  public.system_logs, public.admin_notes from anon, authenticated;

grant select, insert, update, delete on public.roles, public.permissions to authenticated;
grant select, insert, delete on public.role_permissions, public.user_roles to authenticated;
grant select on public.product_variants to anon, authenticated;
grant insert, update, delete on public.product_variants to authenticated;
grant select, insert, update, delete on public.provider_products to authenticated;
grant select on public.provider_logs, public.provider_webhook_events to authenticated;
grant select on public.order_items, public.order_status_history, public.payments, public.withdrawals to authenticated;
grant select, insert, update on public.support_tickets to authenticated;
grant select, insert on public.support_messages to authenticated;
grant select, update on public.notifications to authenticated;
grant select, insert, delete on public.favorites to authenticated;
grant select on public.banners, public.pages, public.faqs, public.discounts to anon, authenticated;
grant insert, update, delete on public.banners, public.pages, public.faqs, public.discounts to authenticated;
grant select, insert, update, delete on public.coupons to authenticated;
grant select, insert on public.system_logs to authenticated;
grant select, insert on public.admin_notes to authenticated;
grant usage, select on all sequences in schema public to authenticated;
-- digital_codes: لا وصول مباشر لأي مستخدم، والخادم فقط عبر service_role

-- الملف الشخصي: يعدّل حقوله غير الحساسة فقط (الرصيد والصلاحيات محميان)
revoke update on public.profiles from authenticated;
grant update (name, phone, preferred_language, preferred_theme) on public.profiles to authenticated;

-- 11) سياسات RLS (drop + create لتكون قابلة لإعادة التشغيل)
drop policy if exists roles_sel on public.roles;
create policy roles_sel on public.roles for select to authenticated using (true);
drop policy if exists roles_adm on public.roles;
create policy roles_adm on public.roles for all to authenticated
  using (public.has_permission('roles.manage')) with check (public.has_permission('roles.manage'));

drop policy if exists perms_sel on public.permissions;
create policy perms_sel on public.permissions for select to authenticated using (true);
drop policy if exists perms_adm on public.permissions;
create policy perms_adm on public.permissions for all to authenticated
  using (public.has_permission('roles.manage')) with check (public.has_permission('roles.manage'));

drop policy if exists rp_sel on public.role_permissions;
create policy rp_sel on public.role_permissions for select to authenticated using (true);
drop policy if exists rp_adm on public.role_permissions;
create policy rp_adm on public.role_permissions for all to authenticated
  using (public.has_permission('roles.manage')) with check (public.has_permission('roles.manage'));

drop policy if exists ur_sel on public.user_roles;
create policy ur_sel on public.user_roles for select to authenticated
  using (user_id=auth.uid() or public.has_permission('users.view'));
drop policy if exists ur_adm on public.user_roles;
create policy ur_adm on public.user_roles for all to authenticated
  using (public.has_permission('roles.manage')) with check (public.has_permission('roles.manage'));

drop policy if exists profiles_self_upd on public.profiles;
create policy profiles_self_upd on public.profiles for update to authenticated
  using (id=auth.uid() and not banned and not frozen) with check (id=auth.uid());

drop policy if exists variants_sel on public.product_variants;
create policy variants_sel on public.product_variants for select to anon, authenticated
  using ((active and exists(select 1 from public.products p where p.id=product_id and p.active and not p.is_archived))
         or public.has_permission('products.manage'));
drop policy if exists variants_adm on public.product_variants;
create policy variants_adm on public.product_variants for all to authenticated
  using (public.has_permission('products.manage')) with check (public.has_permission('products.manage'));

drop policy if exists pprod_adm on public.provider_products;
create policy pprod_adm on public.provider_products for all to authenticated
  using (public.has_permission('providers.manage')) with check (public.has_permission('providers.manage'));
drop policy if exists plogs_sel on public.provider_logs;
create policy plogs_sel on public.provider_logs for select to authenticated using (public.has_permission('logs.view'));
drop policy if exists pwh_sel on public.provider_webhook_events;
create policy pwh_sel on public.provider_webhook_events for select to authenticated using (public.has_permission('logs.view'));

drop policy if exists oi_sel on public.order_items;
create policy oi_sel on public.order_items for select to authenticated
  using (exists(select 1 from public.orders o where o.id=order_id and o.user_id=auth.uid()) or public.has_permission('orders.view'));
drop policy if exists osh_sel on public.order_status_history;
create policy osh_sel on public.order_status_history for select to authenticated
  using (exists(select 1 from public.orders o where o.id=order_id and o.user_id=auth.uid()) or public.has_permission('orders.view'));
drop policy if exists pay_sel on public.payments;
create policy pay_sel on public.payments for select to authenticated
  using (user_id=auth.uid() or public.has_permission('payments.review'));
drop policy if exists wd_sel on public.withdrawals;
create policy wd_sel on public.withdrawals for select to authenticated
  using (user_id=auth.uid() or public.has_permission('payments.review'));

-- الدعم: الملاحظات الداخلية لا تظهر للزبون أبداً
drop policy if exists tk_sel on public.support_tickets;
create policy tk_sel on public.support_tickets for select to authenticated
  using (user_id=auth.uid() or public.has_permission('support.view'));
drop policy if exists tk_ins on public.support_tickets;
create policy tk_ins on public.support_tickets for insert to authenticated
  with check (user_id=auth.uid());
drop policy if exists tk_upd on public.support_tickets;
create policy tk_upd on public.support_tickets for update to authenticated
  using (public.has_permission('support.reply')) with check (public.has_permission('support.reply'));

drop policy if exists msg_sel on public.support_messages;
create policy msg_sel on public.support_messages for select to authenticated
  using (public.has_permission('support.view')
         or (not is_internal and exists(select 1 from public.support_tickets t where t.id=ticket_id and t.user_id=auth.uid())));
drop policy if exists msg_ins on public.support_messages;
create policy msg_ins on public.support_messages for insert to authenticated
  with check (
    (sender_id=auth.uid() and not is_staff and not is_internal
      and exists(select 1 from public.support_tickets t where t.id=ticket_id and t.user_id=auth.uid()))
    or (sender_id=auth.uid() and is_staff and public.has_permission('support.reply')));

drop policy if exists notif_sel on public.notifications;
create policy notif_sel on public.notifications for select to authenticated
  using (user_id=auth.uid() or user_id is null);
drop policy if exists notif_upd on public.notifications;
create policy notif_upd on public.notifications for update to authenticated
  using (user_id=auth.uid()) with check (user_id=auth.uid());

drop policy if exists fav_own on public.favorites;
create policy fav_own on public.favorites for all to authenticated
  using (user_id=auth.uid()) with check (user_id=auth.uid());

drop policy if exists banners_sel on public.banners;
create policy banners_sel on public.banners for select to anon, authenticated
  using ((active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now()))
         or public.has_permission('cms.manage'));
drop policy if exists banners_adm on public.banners;
create policy banners_adm on public.banners for all to authenticated
  using (public.has_permission('cms.manage')) with check (public.has_permission('cms.manage'));

drop policy if exists pages_sel on public.pages;
create policy pages_sel on public.pages for select to anon, authenticated
  using (published or public.has_permission('cms.manage'));
drop policy if exists pages_adm on public.pages;
create policy pages_adm on public.pages for all to authenticated
  using (public.has_permission('cms.manage')) with check (public.has_permission('cms.manage'));

drop policy if exists faqs_sel on public.faqs;
create policy faqs_sel on public.faqs for select to anon, authenticated
  using (active or public.has_permission('cms.manage'));
drop policy if exists faqs_adm on public.faqs;
create policy faqs_adm on public.faqs for all to authenticated
  using (public.has_permission('cms.manage')) with check (public.has_permission('cms.manage'));

drop policy if exists disc_sel on public.discounts;
create policy disc_sel on public.discounts for select to anon, authenticated
  using ((active and (ends_at is null or ends_at>now())) or public.has_permission('prices.manage'));
drop policy if exists disc_adm on public.discounts;
create policy disc_adm on public.discounts for all to authenticated
  using (public.has_permission('prices.manage')) with check (public.has_permission('prices.manage'));

-- الكوبونات: الكود لا يُعرض للعامة أبداً
drop policy if exists coup_adm on public.coupons;
create policy coup_adm on public.coupons for all to authenticated
  using (public.has_permission('prices.manage')) with check (public.has_permission('prices.manage'));

drop policy if exists syslog_sel on public.system_logs;
create policy syslog_sel on public.system_logs for select to authenticated using (public.has_permission('logs.view'));
drop policy if exists syslog_ins on public.system_logs;
create policy syslog_ins on public.system_logs for insert to authenticated
  with check (public.has_permission('logs.view'));
drop policy if exists notes_sel on public.admin_notes;
create policy notes_sel on public.admin_notes for select to authenticated using (public.has_permission('users.view'));
drop policy if exists notes_ins on public.admin_notes;
create policy notes_ins on public.admin_notes for insert to authenticated
  with check (public.has_permission('users.manage') and author_id=auth.uid());

-- 12) صلاحيات تنفيذ الدوال الجديدة
-- anon يحتاجها لأن سياسات القراءة العامة (الباقات، البانرات، الأسئلة، الصفحات) تستدعيها؛
-- وهي ترجع false عندما لا يوجد مستخدم مسجّل، فلا تكشف شيئاً.
revoke execute on function public.has_permission(text) from public;
grant execute on function public.has_permission(text) to anon, authenticated;
revoke execute on function public.reserve_digital_code(int,bigint,bigint) from public, anon, authenticated;
grant execute on function public.reserve_digital_code(int,bigint,bigint) to service_role;
revoke execute on function public.request_withdrawal(numeric,text,text) from public, anon;
grant execute on function public.request_withdrawal(numeric,text,text) to authenticated;
revoke execute on function public.admin_review_withdrawal(bigint,text,text) from public, anon;
grant execute on function public.admin_review_withdrawal(bigint,text,text) to authenticated;

-- 13) بيانات أساسية: الأدوار والصلاحيات (قابلة للتعديل من الإدارة)
insert into public.roles(code,name_ar,name_en) values
  ('super_admin','المدير العام','Super Admin'),
  ('admin','مدير','Admin'),
  ('manager','مشرف متجر','Manager'),
  ('support','دعم فني','Support'),
  ('customer','زبون','Customer')
on conflict (code) do nothing;

insert into public.permissions(code,description) values
  ('orders.view','عرض الطلبات'),
  ('orders.manage','تغيير حالات الطلبات ومعالجتها'),
  ('orders.refund','تنفيذ الاسترداد'),
  ('products.manage','إدارة المنتجات والباقات والتصنيفات'),
  ('prices.manage','إدارة الأسعار والخصومات والكوبونات'),
  ('payments.review','مراجعة الإيداعات والسحوبات'),
  ('wallet.adjust','تعديلات الرصيد الإدارية'),
  ('users.view','عرض المستخدمين'),
  ('users.manage','تعديل المستخدمين وحظرهم وملاحظاتهم'),
  ('roles.manage','إدارة الأدوار والصلاحيات'),
  ('providers.manage','إدارة المزودين وAPI والربط'),
  ('cms.manage','إدارة المحتوى والبانرات والصفحات'),
  ('settings.manage','إعدادات الموقع'),
  ('support.view','عرض تذاكر الدعم'),
  ('support.reply','الرد على التذاكر وإدارتها'),
  ('reports.view','عرض التقارير'),
  ('logs.view','عرض السجلات')
on conflict (code) do nothing;

-- المدير العام يحصل على كل الصلاحيات الحالية والمستقبلية عند إعادة التشغيل
insert into public.role_permissions(role_code,permission_code)
  select 'super_admin', code from public.permissions
on conflict do nothing;

insert into public.role_permissions(role_code,permission_code) values
  ('admin','orders.view'),('admin','orders.manage'),('admin','orders.refund'),('admin','products.manage'),
  ('admin','prices.manage'),('admin','payments.review'),('admin','wallet.adjust'),('admin','users.view'),
  ('admin','users.manage'),('admin','providers.manage'),('admin','cms.manage'),('admin','settings.manage'),
  ('admin','support.view'),('admin','support.reply'),('admin','reports.view'),('admin','logs.view'),
  ('manager','orders.view'),('manager','orders.manage'),('manager','products.manage'),('manager','prices.manage'),
  ('manager','payments.review'),('manager','users.view'),('manager','reports.view'),
  ('support','orders.view'),('support','users.view'),('support','support.view'),('support','support.reply')
on conflict do nothing;

-- 14) الإعدادات (key/value). لا تُخزَّن هنا أي أسرار أو مفاتيح API.
insert into public.settings(key,value) values
  ('store_name_en','TAIM STORE'),
  ('store_description_ar',''),('store_description_en',''),
  ('logo_url',''),('primary_color','#0b1b4b'),('accent_color','#2563eb'),
  ('default_language','ar'),('default_theme','system'),
  ('timezone','Asia/Damascus'),
  ('registration_open','1'),
  ('maintenance_message_ar',''),('maintenance_message_en',''),
  ('announcement_active','0'),
  ('popup_enabled','0'),('popup_text_ar',''),('popup_text_en',''),
  ('tax_percent','0'),('seo_title',''),('seo_description',''),
  ('whatsapp',''),('telegram',''),('facebook',''),
  ('contact_email',''),('about_text',''),('support_hours',''),
  ('footer_text_ar',''),('footer_text_en',''),
  ('order_retry_limit','3'),('email_sender_name','TAIM STORE')
on conflict (key) do nothing;

commit;

-- ---------------------------------------------------------------------
-- تحقق اختياري بعد التشغيل
-- select tablename, rowsecurity from pg_tables where schemaname='public' order by tablename;
-- أول مدير عام (بعد تسجيل حسابك في الموقع):
-- update public.profiles set is_admin=true where email='YOUR_EMAIL@example.com';


-- ===== SOURCE: 002_orders_v2.sql =====
-- TAIM STORE — المرحلة 2 (قاعدة البيانات): إنشاء الطلب v2 + الاسترداد
-- شغّله بعد TAIM_STORE_full_migration.sql. آمن لإعادة التشغيل.
-- يبقي place_order القديمة كما هي للتوافق.
begin;

-- إنشاء طلب: السعر يُحسب هنا فقط (لا يُقبل من المتصفح) + idempotency_key يمنع الخصم المكرر
create or replace function public.place_order_v2(
  p_product int, p_variant bigint, p_target text, p_qty int, p_idem text)
returns bigint language plpgsql security definer set search_path=public as $$
declare
  uid uuid := auth.uid();
  pf  public.profiles; pr public.products; v public.product_variants;
  total numeric(14,3); cst numeric(14,3); oid bigint; st text; q int;
begin
  if uid is null then raise exception 'AUTH'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_IDEM'; end if;

  -- طلب مكرر بنفس المفتاح => نعيد نفس الطلب دون أي خصم
  select id into oid from public.orders where user_id=uid and idempotency_key=p_idem;
  if found then return oid; end if;

  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin
    then raise exception 'MAINT'; end if;

  -- إعادة الفحص بعد القفل (سباق طلبين متزامنين بنفس المفتاح)
  select id into oid from public.orders where user_id=uid and idempotency_key=p_idem;
  if found then return oid; end if;

  select * into pr from public.products where id=p_product and active and not coalesce(is_archived,false);
  if not found then raise exception 'NO_PRODUCT'; end if;
  if p_target is null or char_length(p_target)>64 or p_target !~ pr.target_regex then raise exception 'BAD_TARGET'; end if;

  if p_variant is not null then
    select * into v from public.product_variants where id=p_variant and product_id=pr.id and active;
    if not found then raise exception 'NO_VARIANT'; end if;
    q := coalesce(p_qty,1);
    if q < 1 or q > 100 then raise exception 'BAD_QTY'; end if;
    total := round(q * v.price, 3);
    cst   := round(q * coalesce(v.cost_price, 0), 3);
  else
    q := p_qty;
    if q is null or q < pr.min_qty or q > pr.max_qty then raise exception 'BAD_QTY'; end if;
    total := round(q * pr.unit_price, 3);
    cst   := round(q * coalesce(pr.cost_price, 0), 3);   -- cost_price = تكلفة الوحدة
  end if;

  if (select count(*) from public.orders where user_id=uid and created_at>now()-interval '1 minute')>=10
    then raise exception 'RATE'; end if;
  if pf.balance < total then raise exception 'LOW_BALANCE'; end if;

  update public.profiles set balance = balance - total where id=uid;

  st := case when pr.fulfillment='api'
               and exists(select 1 from public.providers where id=pr.provider_id and active)
             then 'queued' else 'processing' end;

  insert into public.orders(user_id, product_id, product_name, target, qty, price, cost, profit, status,
                            idempotency_key, delivery_type, variant_id, provider_id)
  values (uid, pr.id, pr.name || coalesce(' · '||v.name_ar,''), p_target, q, total, cst, total-cst, st,
          p_idem, coalesce(pr.delivery_type, pr.fulfillment), v.id, pr.provider_id)
  returning id into oid;

  insert into public.ledger(user_id, kind, amount, reference_type, reference_id, note, idempotency_key)
  values (uid, 'order', -total, 'order', oid::text, 'طلب #'||oid||' · '||pr.name, 'order:'||oid);
  return oid;
end $$;

-- استرداد طلب (مرة واحدة فقط) — للموظف الذي يملك orders.refund
create or replace function public.refund_order(p_order bigint, p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare o public.orders;
begin
  if not public.has_permission('orders.refund') then raise exception 'FORBIDDEN'; end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  if o.status in ('refunded','rejected','cancelled') then raise exception 'ALREADY_REFUNDED'; end if;
  if o.status in ('completed','done') then raise exception 'ALREADY_COMPLETED'; end if;

  update public.profiles set balance = balance + o.price where id=o.user_id;
  insert into public.ledger(user_id, kind, amount, reference_type, reference_id, note, idempotency_key)
  values (o.user_id, 'refund', o.price, 'order', o.id::text,
          coalesce(p_note,'استرجاع طلب #'||o.id), 'refund:'||o.id);
  update public.orders set status='refunded', note=coalesce(p_note,note), updated_at=now() where id=o.id;
  perform public.log_admin('refund_order', jsonb_build_object('id',o.id,'amount',o.price));
end $$;

revoke execute on function public.place_order_v2(int,bigint,text,int,text) from public, anon;
grant  execute on function public.place_order_v2(int,bigint,text,int,text) to authenticated;
revoke execute on function public.refund_order(bigint,text) from public, anon;
grant  execute on function public.refund_order(bigint,text) to authenticated;
commit;


-- ===== SOURCE: 003_provider_queue.sql =====
-- TAIM STORE — 003: durable provider queue foundation
-- Additive migration. Run after 000_base_schema.sql, 001_full_migration.sql and 002_orders_v2.sql.
-- Does not remove or rewrite existing financial/order data.
begin;

create table if not exists public.provider_queue (
  id bigserial primary key,
  order_id bigint not null unique references public.orders(id) on delete restrict,
  provider_id int references public.providers(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending','processing','retry','manual_review','completed','failed')),
  attempts int not null default 0 check (attempts >= 0),
  max_attempts int not null default 3 check (max_attempts between 1 and 20),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  lock_token uuid,
  last_error text,
  external_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists provider_queue_ready_idx
  on public.provider_queue(status, available_at, created_at)
  where status in ('pending','retry');
create index if not exists provider_queue_stale_idx
  on public.provider_queue(locked_at)
  where status='processing';

alter table public.provider_queue enable row level security;
revoke all on public.provider_queue from anon, authenticated;
grant all on public.provider_queue to service_role;

-- Queue API orders created by place_order_v2. The unique order_id prevents duplicate enqueue.
create or replace function public.enqueue_provider_order()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status='queued' and (
    coalesce(new.delivery_type,'')='api'
    or exists(select 1 from public.products p where p.id=new.product_id and p.fulfillment='api')
  ) then
    insert into public.provider_queue(order_id,provider_id)
    values(new.id,new.provider_id)
    on conflict (order_id) do nothing;
  end if;
  return new;
end $$;

drop trigger if exists orders_enqueue_provider on public.orders;
create trigger orders_enqueue_provider
after insert on public.orders
for each row execute function public.enqueue_provider_order();

-- Backfill only eligible historical queued API orders. Existing queue rows are untouched.
insert into public.provider_queue(order_id,provider_id)
select o.id,o.provider_id
from public.orders o
where o.status='queued'
  and (
    coalesce(o.delivery_type,'')='api'
    or exists(select 1 from public.products p where p.id=o.product_id and p.fulfillment='api')
  )
on conflict (order_id) do nothing;

-- Claim exactly one ready task with SKIP LOCKED. A service-role JWT is mandatory.
create or replace function public.claim_provider_job()
returns table (
  queue_id bigint,
  order_id bigint,
  provider_id int,
  attempt int,
  lock_token uuid
)
language plpgsql security definer set search_path=public as $$
declare v_id bigint; v_token uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'FORBIDDEN';
  end if;

  select q.id into v_id
  from public.provider_queue q
  where q.status in ('pending','retry')
    and q.available_at <= now()
  order by q.available_at, q.id
  for update skip locked
  limit 1;

  if v_id is null then return; end if;
  v_token := gen_random_uuid();

  return query
  update public.provider_queue q
  set status='processing',
      attempts=q.attempts+1,
      locked_at=now(),
      lock_token=v_token,
      updated_at=now()
  where q.id=v_id
  returning q.id,q.order_id,q.provider_id,q.attempts,q.lock_token;
end $$;

-- A completed response is the only path that marks an API order completed.
create or replace function public.complete_provider_job(
  p_queue_id bigint, p_lock_token uuid, p_external_ref text default null
) returns void language plpgsql security definer set search_path=public as $$
declare q public.provider_queue;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  select * into q from public.provider_queue
  where id=p_queue_id and status='processing' and lock_token=p_lock_token
  for update;
  if not found then raise exception 'STALE_LOCK'; end if;

  update public.provider_queue
  set status='completed', external_ref=p_external_ref, completed_at=now(),
      locked_at=null, lock_token=null, updated_at=now(), last_error=null
  where id=p_queue_id;

  update public.orders
  set status='completed', provider_ref=p_external_ref, fulfilled_at=now(),
      updated_at=now(), last_error=null
  where id=q.order_id and status in ('queued','sending','processing');
end $$;

-- An ambiguous timeout MUST be routed to manual review; never retry/failover automatically.
create or replace function public.fail_provider_job(
  p_queue_id bigint,
  p_lock_token uuid,
  p_error text,
  p_retryable boolean default false,
  p_ambiguous boolean default true,
  p_retry_delay_seconds int default 60
) returns text language plpgsql security definer set search_path=public as $$
declare q public.provider_queue; next_state text;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  select * into q from public.provider_queue
  where id=p_queue_id and status='processing' and lock_token=p_lock_token
  for update;
  if not found then raise exception 'STALE_LOCK'; end if;

  if p_ambiguous then
    next_state := 'manual_review';
  elsif p_retryable and q.attempts < q.max_attempts then
    next_state := 'retry';
  else
    next_state := 'failed';
  end if;

  update public.provider_queue
  set status=next_state,
      last_error=left(coalesce(p_error,'Provider execution failed'),2000),
      available_at=case when next_state='retry'
        then now()+make_interval(secs=>greatest(5,least(coalesce(p_retry_delay_seconds,60),86400)))
        else available_at end,
      locked_at=null, lock_token=null, updated_at=now()
  where id=p_queue_id;

  if next_state='manual_review' then
    update public.orders set status='processing',
      last_error='Manual review required: '||left(coalesce(p_error,'ambiguous provider result'),1500),
      updated_at=now()
    where id=q.order_id;
  elsif next_state='retry' then
    update public.orders set status='queued',
      last_error=left(coalesce(p_error,'Provider retry scheduled'),1500),
      updated_at=now()
    where id=q.order_id;
  else
    -- Do not refund automatically here: refund policy must be an explicit admin action.
    update public.orders set status='rejected',
      last_error=left(coalesce(p_error,'Provider execution failed'),1500),
      updated_at=now()
    where id=q.order_id;
  end if;

  return next_state;
end $$;

revoke execute on function public.claim_provider_job() from public, anon, authenticated;
grant execute on function public.claim_provider_job() to service_role;
revoke execute on function public.complete_provider_job(bigint,uuid,text) from public, anon, authenticated;
grant execute on function public.complete_provider_job(bigint,uuid,text) to service_role;
revoke execute on function public.fail_provider_job(bigint,uuid,text,boolean,boolean,int) from public, anon, authenticated;
grant execute on function public.fail_provider_job(bigint,uuid,text,boolean,boolean,int) to service_role;

commit;


-- ===== SOURCE: 004_provider_execution.sql =====
-- TAIM STORE — 004: provider execution contract and safe queue recovery
-- Additive only. Apply after 003_provider_queue.sql on a backed-up staging database first.
begin;

-- Provider request/response contracts are configuration, never executable code.
alter table public.providers
  add column if not exists adapter_code text not null default 'generic_http'
    check (adapter_code in ('generic_http')),
  add column if not exists supports_idempotency boolean not null default false,
  add column if not exists health_checked_at timestamptz,
  add column if not exists consecutive_failures int not null default 0 check (consecutive_failures >= 0);

alter table public.products
  add column if not exists provider_field_map jsonb not null default '{}'::jsonb,
  add column if not exists required_fields jsonb not null default '[{"key":"target","type":"string","required":true}]'::jsonb,
  add column if not exists optional_fields jsonb not null default '[]'::jsonb;

alter table public.provider_queue
  add column if not exists request_started_at timestamptz,
  add column if not exists last_response_at timestamptz;

create index if not exists orders_provider_id_idx on public.orders(provider_id, created_at desc);

-- Claim also moves the order to sending; the lease token fences stale workers.
create or replace function public.claim_provider_job()
returns table (queue_id bigint, order_id bigint, provider_id int, attempt int, lock_token uuid)
language plpgsql security definer set search_path=public as $$
declare v_id bigint; v_order bigint; v_token uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  select q.id, q.order_id into v_id, v_order
  from public.provider_queue q
  where q.status in ('pending','retry') and q.available_at <= now()
  order by q.available_at, q.id
  for update skip locked limit 1;
  if v_id is null then return; end if;
  v_token := gen_random_uuid();
  return query
  update public.provider_queue q
  set status='processing', attempts=q.attempts+1, locked_at=now(), lock_token=v_token,
      request_started_at=now(), updated_at=now()
  where q.id=v_id
  returning q.id,q.order_id,q.provider_id,q.attempts,q.lock_token;
  update public.orders set status='sending', updated_at=now()
  where id=v_order and status in ('queued','sending');
end $$;
revoke execute on function public.claim_provider_job() from public, anon, authenticated;
grant execute on function public.claim_provider_job() to service_role;

-- A worker crash after claiming a task is an unknown provider outcome. Never auto-requeue it.
create or replace function public.review_stale_provider_jobs(p_age_seconds int default 180)
returns int language plpgsql security definer set search_path=public as $$
declare changed int;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  update public.provider_queue
  set status='manual_review',
      last_error='Worker lease expired; provider outcome is unknown. Verify with provider before retrying.',
      locked_at=null, lock_token=null, updated_at=now()
  where status='processing'
    and locked_at < now() - make_interval(secs=>greatest(60,least(coalesce(p_age_seconds,180),3600)));
  get diagnostics changed = row_count;

  update public.orders o
  set status='processing',
      last_error='Manual review required: worker lease expired; provider outcome is unknown.',
      updated_at=now()
  from public.provider_queue q
  where q.order_id=o.id and q.status='manual_review'
    and o.status in ('queued','sending','processing');
  return changed;
end $$;

revoke execute on function public.review_stale_provider_jobs(int) from public, anon, authenticated;
grant execute on function public.review_stale_provider_jobs(int) to service_role;

-- Explicit administrative requeue is guarded by a permission check and only allowed after manual verification.
create or replace function public.admin_requeue_provider_job(p_queue_id bigint, p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare q public.provider_queue;
begin
  if not public.has_permission('providers.manage') then raise exception 'FORBIDDEN'; end if;
  if length(trim(coalesce(p_note,''))) < 8 then raise exception 'REVIEW_NOTE_REQUIRED'; end if;
  select * into q from public.provider_queue where id=p_queue_id for update;
  if not found then raise exception 'NO_JOB'; end if;
  if q.status <> 'manual_review' then raise exception 'NOT_IN_MANUAL_REVIEW'; end if;
  update public.provider_queue set status='pending', attempts=0, available_at=now(),
    last_error='Manually requeued after verification: '||left(p_note,1000), updated_at=now()
  where id=p_queue_id;
  update public.orders set status='queued', last_error=null, updated_at=now()
  where id=q.order_id and status='processing';
  perform public.log_admin('provider_job_requeued', jsonb_build_object('queue_id',p_queue_id,'order_id',q.order_id,'note',left(p_note,1000)));
end $$;
revoke execute on function public.admin_requeue_provider_job(bigint,text) from public, anon;
grant execute on function public.admin_requeue_provider_job(bigint,text) to authenticated;

commit;


-- ===== SOURCE: 005_provider_admin_logs.sql =====
-- TAIM STORE — 005: provider admin permissions and connection-test audit logs
-- Additive/replace-policy migration. No existing records are removed.
begin;

-- Let delegated administrators manage providers according to the existing permission model.
drop policy if exists prov_adm on public.providers;
create policy prov_adm on public.providers for all to authenticated
  using (public.has_permission('providers.manage'))
  with check (public.has_permission('providers.manage'));

-- Connection test events are writable only by provider managers; log viewers retain read access.
grant insert on public.provider_logs to authenticated;
drop policy if exists provider_logs_admin_insert on public.provider_logs;
create policy provider_logs_admin_insert on public.provider_logs
  for insert to authenticated
  with check (public.has_permission('providers.manage'));

commit;


-- ===== SOURCE: 006_currency_vip.sql =====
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


-- ===== SOURCE: 007_atomic_checkout_currency.sql =====
-- TAIM STORE · Phase 6: atomic checkout with currency + VIP snapshots
-- Additive and backward-compatible. Wallet ledger remains denominated in USD.
begin;

alter table public.orders
  add column if not exists currency_amount numeric(18,6),
  add column if not exists vip_discount_percent numeric(5,2) not null default 0,
  add column if not exists base_amount_usd numeric(18,6),
  add column if not exists final_amount_usd numeric(18,6);

alter table public.order_items
  add column if not exists currency_code text not null default 'USD',
  add column if not exists exchange_rate_snapshot numeric(18,6) not null default 1,
  add column if not exists vip_discount_percent numeric(5,2) not null default 0;

create index if not exists orders_user_idem_idx
  on public.orders(user_id,idempotency_key) where idempotency_key is not null;

create or replace function public.place_order_v3(
  p_product int,
  p_variant bigint,
  p_target text,
  p_qty int,
  p_idem text,
  p_currency text default 'USD'
) returns bigint
language plpgsql security definer set search_path=public as $$
declare
  uid uuid:=auth.uid();
  pf public.profiles;
  pr public.products;
  v public.product_variants;
  oid bigint;
  q int;
  unit_base numeric(18,6);
  base_total numeric(18,6);
  discount_pct numeric(5,2):=0;
  discount_total numeric(18,6):=0;
  final_usd numeric(18,6);
  exchange numeric(18,6):=1;
  final_local numeric(18,6);
  current_vip smallint:=1;
  current_wholesale boolean:=false;
  order_status text;
  idem_ledger text;
begin
  if uid is null then raise exception 'AUTH'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_IDEM'; end if;
  if p_currency not in ('USD','SYP') then raise exception 'UNSUPPORTED_CURRENCY'; end if;

  -- Lock wallet row before reading/updating balance; this serializes concurrent checkouts.
  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin then
    raise exception 'MAINT';
  end if;

  -- Idempotency is rechecked after acquiring the user's row lock.
  select id into oid from public.orders where user_id=uid and idempotency_key=p_idem;
  if found then return oid; end if;

  select * into pr from public.products
   where id=p_product and active and not coalesce(is_archived,false);
  if not found then raise exception 'NO_PRODUCT'; end if;
  if p_target is null or char_length(p_target)>64 or p_target !~ pr.target_regex then
    raise exception 'BAD_TARGET';
  end if;

  if p_variant is not null then
    select * into v from public.product_variants
     where id=p_variant and product_id=pr.id and active;
    if not found then raise exception 'NO_VARIANT'; end if;
    q:=coalesce(p_qty,1);
    if q<1 or q>100 then raise exception 'BAD_QTY'; end if;
    unit_base:=v.price;
  else
    q:=p_qty;
    if q is null or q<pr.min_qty or q>pr.max_qty then raise exception 'BAD_QTY'; end if;
    unit_base:=pr.unit_price;
  end if;

  select coalesce(p.vip_level,1),coalesce(p.is_wholesale,false)
    into current_vip,current_wholesale
    from public.profiles p where p.id=uid;
  current_vip:=greatest(1,least(6,coalesce(current_vip,1)));

  if current_vip=6 and not current_wholesale then current_vip:=5; end if;
  select coalesce(vl.discount_percent,0) into discount_pct
    from public.vip_levels vl
   where vl.level=current_vip and vl.enabled
     and (not vl.wholesale_only or current_wholesale);
  discount_pct:=coalesce(discount_pct,0);
  if exists(select 1 from public.vip_product_exclusions x
             where x.level=current_vip and x.product_id=pr.id) then
    discount_pct:=0;
  end if;

  base_total:=round(unit_base*q,6);
  discount_total:=round(base_total*discount_pct/100,6);
  final_usd:=round(base_total-discount_total,3);

  if not exists(select 1 from public.supported_currencies c
                 where c.code=p_currency and c.enabled) then
    raise exception 'CURRENCY_DISABLED';
  end if;
  if p_currency='SYP' then
    select er.rate into exchange from public.exchange_rates er
     where er.base_currency='USD' and er.quote_currency='SYP'
     order by er.effective_at desc,er.id desc limit 1;
    if exchange is null or exchange<=0 then raise exception 'EXCHANGE_RATE_MISSING'; end if;
  end if;
  final_local:=case when p_currency='SYP' then round(final_usd*exchange,0) else final_usd end;

  -- Customer wallet is maintained in USD. SYP is a display/quote currency only.
  if pf.balance<final_usd then raise exception 'LOW_BALANCE'; end if;
  if (select count(*) from public.orders where user_id=uid and created_at>now()-interval '1 minute')>=10 then
    raise exception 'RATE';
  end if;

  update public.profiles set balance=balance-final_usd where id=uid;
  order_status:=case when pr.fulfillment='api'
    and exists(select 1 from public.providers where id=pr.provider_id and active)
    then 'queued' else 'processing' end;

  insert into public.orders(
    user_id,product_id,product_name,target,qty,price,cost,profit,status,
    idempotency_key,delivery_type,variant_id,provider_id,
    currency_code,exchange_rate_snapshot,vip_level_snapshot,vip_discount_amount,
    vip_discount_percent,base_amount_usd,final_amount_usd,currency_amount
  ) values (
    uid,pr.id,pr.name||case when p_variant is not null then ' · '||v.name_ar else '' end,
    p_target,q,round(final_usd,3),
    round(q*case when p_variant is not null then coalesce(v.cost_price,0) else coalesce(pr.cost_price,0) end,3),
    round(final_usd-(q*case when p_variant is not null then coalesce(v.cost_price,0) else coalesce(pr.cost_price,0) end),3),
    order_status,p_idem,coalesce(pr.delivery_type,pr.fulfillment),p_variant,pr.provider_id,
    p_currency,exchange,current_vip,round(discount_total,6),discount_pct,
    base_total,final_usd,final_local
  ) returning id into oid;

  insert into public.order_items(
    order_id,product_id,variant_id,product_name,qty,unit_price,total,
    currency_code,exchange_rate_snapshot,vip_discount_percent
  ) values (
    oid,pr.id,p_variant,pr.name||case when p_variant is not null then ' · '||v.name_ar else '' end,
    q,round(final_usd/nullif(q,0),6),round(final_usd,3),p_currency,exchange,discount_pct
  );

  idem_ledger:='order:'||oid;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
  values(uid,'order',-round(final_usd,3),round(pf.balance-final_usd,3),'order',oid::text,
         'طلب #'||oid||' · '||pr.name,idem_ledger);
  return oid;
end $$;

revoke all on function public.place_order_v3(int,bigint,text,int,text,text) from public,anon;
grant execute on function public.place_order_v3(int,bigint,text,int,text,text) to authenticated;

commit;


-- ===== SOURCE: 008_wallet_deposits_ledger.sql =====
-- TAIM STORE · Phase 7: auditable manual deposits and wallet ledger hardening
-- Additive migration. Does not remove or rewrite existing financial records.
begin;

alter table public.topups
  add column if not exists currency_code text not null default 'SYP' check (currency_code in ('USD','SYP')),
  add column if not exists exchange_rate_snapshot numeric(18,6) not null default 1 check (exchange_rate_snapshot > 0),
  add column if not exists idempotency_key text,
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz;

create unique index if not exists topups_user_idem_uq
  on public.topups(user_id,idempotency_key) where idempotency_key is not null;
create index if not exists topups_pending_created_idx
  on public.topups(created_at desc) where status='pending';

-- Payment reviewers may inspect all deposit requests; customers remain limited to their own.
drop policy if exists top_sel on public.topups;
create policy top_sel on public.topups for select to authenticated
  using (user_id=auth.uid() or public.is_admin() or public.has_permission('payments.review'));

-- Private proof storage. Files are stored under <auth.uid()>/<random-name>.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('deposit-proofs','deposit-proofs',false,5242880,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false,file_size_limit=5242880,
  allowed_mime_types=array['image/jpeg','image/png','image/webp','application/pdf'];

drop policy if exists deposit_proofs_insert_own on storage.objects;
create policy deposit_proofs_insert_own on storage.objects
 for insert to authenticated with check (
   bucket_id='deposit-proofs' and (storage.foldername(name))[1]=auth.uid()::text
 );
drop policy if exists deposit_proofs_read_own_or_review on storage.objects;
create policy deposit_proofs_read_own_or_review on storage.objects
 for select to authenticated using (
   bucket_id='deposit-proofs' and (
     (storage.foldername(name))[1]=auth.uid()::text
     or public.has_permission('payments.review')
   )
 );

-- Deposit amount is entered in the method's settlement currency.
-- Customer wallet is USD-denominated; SYP deposits are converted using a fixed snapshot.
create or replace function public.submit_topup_v2(
  p_method int, p_txn text, p_amount numeric, p_currency text,
  p_image text, p_idem text
) returns bigint
language plpgsql security definer set search_path=public as $$
declare
  uid uuid:=auth.uid(); pf public.profiles; m public.topup_methods;
  tid bigint; credit_usd numeric(14,3); rate numeric(18,6):=1;
begin
  if uid is null then raise exception 'AUTH'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_IDEM'; end if;
  if p_currency not in ('USD','SYP') then raise exception 'BAD_CURRENCY'; end if;

  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin then
    raise exception 'MAINT';
  end if;

  select id into tid from public.topups where user_id=uid and idempotency_key=p_idem;
  if found then return tid; end if;

  select * into m from public.topup_methods where id=p_method and active;
  if not found then raise exception 'NO_METHOD'; end if;
  if coalesce(m.payment_mode,'manual')<>'manual' then raise exception 'AUTOMATIC_PROVIDER_NOT_CONFIGURED'; end if;
  if m.currency<>p_currency then raise exception 'CURRENCY_MISMATCH'; end if;
  if p_txn is null or p_txn !~ '^[A-Za-z0-9-]{6,64}$' then raise exception 'BAD_TXN'; end if;
  if p_amount is null or p_amount<m.min_amount or (m.max_amount is not null and p_amount>m.max_amount) then
    raise exception 'BAD_AMOUNT';
  end if;
  if p_image is null or p_image !~ ('^'||uid::text||'/[A-Za-z0-9._-]{10,120}$') then raise exception 'PROOF_REQUIRED'; end if;
  if (select count(*) from public.topups where user_id=uid and status='pending')>=5 then raise exception 'TOO_MANY_PENDING'; end if;

  if p_currency='SYP' then
    select er.rate into rate from public.exchange_rates er
     where er.base_currency='USD' and er.quote_currency='SYP'
     order by er.effective_at desc,er.id desc limit 1;
    if rate is null or rate<=0 then raise exception 'EXCHANGE_RATE_MISSING'; end if;
    credit_usd:=round(p_amount/rate,3);
  else
    credit_usd:=round(p_amount,3);
  end if;
  if credit_usd<=0 then raise exception 'BAD_AMOUNT'; end if;

  begin
    insert into public.topups(user_id,method_id,method_name,txn,amount,credit,image_path,
      currency_code,exchange_rate_snapshot,idempotency_key,status)
    values(uid,m.id,m.name,p_txn,p_amount,credit_usd,p_image,p_currency,rate,p_idem,'pending')
    returning id into tid;
  exception when unique_violation then
    raise exception 'DUP_TXN_OR_IDEMPOTENCY';
  end;
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
  values(uid,'deposit','تم استلام طلب الإيداع','Deposit request received',
    'طلب الإيداع #'||tid||' قيد المراجعة.','Deposit #'||tid||' is awaiting review.','/account/wallet');
  return tid;
end $$;

create or replace function public.admin_review_topup_v2(
  p_id bigint, p_approve boolean, p_note text default null
) returns void
language plpgsql security definer set search_path=public as $$
declare t public.topups; pf public.profiles; new_balance numeric(14,3);
begin
  if not public.has_permission('payments.review') then raise exception 'FORBIDDEN'; end if;
  select * into t from public.topups where id=p_id and status='pending' for update;
  if not found then raise exception 'NOT_PENDING'; end if;
  if t.credit<=0 then raise exception 'INVALID_CREDIT'; end if;

  if p_approve then
    select * into pf from public.profiles where id=t.user_id for update;
    if not found then raise exception 'USER_NOT_FOUND'; end if;
    update public.profiles set balance=balance+t.credit where id=t.user_id returning balance into new_balance;
    update public.topups set status='approved',note=left(coalesce(p_note,''),500),
      reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
    insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
    values(t.user_id,'topup',t.credit,new_balance,'topup',t.id::text,
      'إيداع #'||t.id||' عبر '||t.method_name,'topup:'||t.id)
    on conflict (idempotency_key) do nothing;
    insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
    values(t.user_id,'success','تم قبول الإيداع','Deposit approved',
      'تمت إضافة '||t.credit||' USD إلى محفظتك.','Your wallet was credited with '||t.credit||' USD.','/account/wallet');
  else
    update public.topups set status='rejected',note=left(coalesce(p_note,''),500),
      reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
    insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
    values(t.user_id,'failure','تم رفض الإيداع','Deposit rejected',
      'تم رفض طلب الإيداع #'||t.id||'. راجع الملاحظة أو تواصل مع الدعم.','Deposit #'||t.id||' was rejected. Check the note or contact support.','/account/wallet');
  end if;

  insert into public.admin_log(admin_id,action,details)
  values(auth.uid(),'review_topup_v2',jsonb_build_object('id',p_id,'approved',p_approve,'credit_usd',t.credit));
end $$;

revoke all on function public.submit_topup_v2(int,text,numeric,text,text,text) from public,anon;
grant execute on function public.submit_topup_v2(int,text,numeric,text,text,text) to authenticated;
revoke all on function public.admin_review_topup_v2(bigint,boolean,text) from public,anon;
grant execute on function public.admin_review_topup_v2(bigint,boolean,text) to authenticated;

commit;
