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
