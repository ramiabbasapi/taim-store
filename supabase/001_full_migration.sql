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
