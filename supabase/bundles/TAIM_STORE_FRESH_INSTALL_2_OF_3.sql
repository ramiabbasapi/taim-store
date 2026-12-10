-- TAIM STORE — FRESH DATABASE INSTALL (PART 2 OF 3)
-- Apply after part 1, then continue with part 3.
-- BRAND-NEW EMPTY DATABASE ONLY. Existing installations must apply only missing
-- numbered migrations after checking Supabase migration history. Back up first.

-- ===== SOURCE: 009_vip_support_notifications.sql =====
-- TAIM STORE · Phase 8: VIP lifecycle, support workflow and notifications
-- Additive migration. Preserve all existing rows and financial history.
begin;

alter table public.profiles
  add column if not exists vip_manual_override boolean not null default false,
  add column if not exists vip_manual_note text;
alter table public.support_tickets
  add column if not exists closed_at timestamptz,
  add column if not exists last_message_at timestamptz;
create index if not exists notifications_unread_idx on public.notifications(user_id,created_at desc) where read_at is null;
create index if not exists tickets_assigned_idx on public.support_tickets(assigned_to,status,updated_at desc);

insert into public.permissions(code,description) values
 ('support.view','عرض تذاكر الدعم'),('support.reply','الرد وإدارة تذاكر الدعم'),
 ('users.vip.manage','إدارة مستويات VIP للعملاء') on conflict (code) do nothing;
insert into public.role_permissions(role_code,permission_code)
select r.code,p.code from public.roles r cross join public.permissions p
where r.code in ('super_admin','admin') and p.code in ('support.view','support.reply','users.vip.manage')
on conflict do nothing;

-- Lifetime paid spend is based only on completed orders. Automatic progression never demotes.
create or replace function public.refresh_customer_vip(p_user uuid)
returns smallint language plpgsql security definer set search_path=public as $$
declare spend numeric(18,3); current_level smallint; target_level smallint;
begin
 if p_user is null then raise exception 'USER_REQUIRED'; end if;
 select vip_level into current_level from public.profiles where id=p_user for update;
 if not found then raise exception 'USER_NOT_FOUND'; end if;
 if exists(select 1 from public.profiles where id=p_user and vip_manual_override) then return current_level; end if;
 select coalesce(sum(coalesce(o.final_amount_usd,o.price)),0) into spend
 from public.orders o where o.user_id=p_user and o.status in ('done','completed') and coalesce(o.final_amount_usd,o.price)>0;
 select coalesce(max(v.level),1) into target_level from public.vip_levels v
 where v.enabled and not v.wholesale_only and v.level between 1 and 5 and spend>=v.lifetime_spend_usd;
 target_level:=greatest(coalesce(current_level,1),target_level);
 if target_level>coalesce(current_level,1) then
   update public.profiles set vip_level=target_level where id=p_user;
   insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
   values(p_user,'success','مبروك! تمت ترقية عضويتك','Congratulations! VIP upgraded',
    'تمت ترقيتك تلقائياً إلى VIP '||target_level||'.','Your membership was automatically upgraded to VIP '||target_level||'.','/account/wallet');
   insert into public.admin_log(admin_id,action,details)
   values(null,'vip_auto_upgrade',jsonb_build_object('user_id',p_user,'from',current_level,'to',target_level,'lifetime_spend_usd',spend));
 end if;
 return target_level;
end $$;

create or replace function public.trg_refresh_vip_after_order()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.status in ('done','completed') and (tg_op='INSERT' or old.status is distinct from new.status) then
   perform public.refresh_customer_vip(new.user_id);
 end if;
 return new;
end $$;
drop trigger if exists orders_refresh_customer_vip on public.orders;
create trigger orders_refresh_customer_vip after insert or update of status on public.orders
for each row execute function public.trg_refresh_vip_after_order();

create or replace function public.admin_set_customer_vip(p_user uuid,p_level smallint,p_wholesale boolean,p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare old_level smallint; old_wholesale boolean;
begin
 if not public.has_permission('users.vip.manage') then raise exception 'FORBIDDEN'; end if;
 if p_level not between 1 and 6 then raise exception 'BAD_LEVEL'; end if;
 if p_level=6 and not coalesce(p_wholesale,false) then raise exception 'VIP6_WHOLESALE_ONLY'; end if;
 select vip_level,is_wholesale into old_level,old_wholesale from public.profiles where id=p_user for update;
 if not found then raise exception 'USER_NOT_FOUND'; end if;
 update public.profiles set vip_level=p_level,is_wholesale=coalesce(p_wholesale,false),
  vip_manual_override=true,vip_manual_note=left(coalesce(p_note,''),500) where id=p_user;
 insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
 values(p_user,'success','تم تحديث عضوية VIP','VIP membership updated','تم تحديث عضويتك إلى VIP '||p_level||'.',
 'Your membership has been updated to VIP '||p_level||'.','/account/wallet');
 insert into public.admin_log(admin_id,action,details) values(auth.uid(),'vip_manual_change',
 jsonb_build_object('user_id',p_user,'from_level',old_level,'to_level',p_level,'from_wholesale',old_wholesale,'to_wholesale',p_wholesale,'note',left(coalesce(p_note,''),500)));
end $$;
create or replace function public.admin_clear_customer_vip_override(p_user uuid)
returns smallint language plpgsql security definer set search_path=public as $$
declare result_level smallint;
begin
 if not public.has_permission('users.vip.manage') then raise exception 'FORBIDDEN'; end if;
 update public.profiles set vip_manual_override=false,vip_manual_note=null where id=p_user;
 if not found then raise exception 'USER_NOT_FOUND'; end if;
 result_level:=public.refresh_customer_vip(p_user);
 insert into public.admin_log(admin_id,action,details) values(auth.uid(),'vip_override_cleared',jsonb_build_object('user_id',p_user,'result_level',result_level));
 return result_level;
end $$;

-- Validated ticket creation and replies; internal staff notes are never customer-readable.
create or replace function public.create_support_ticket(p_subject text,p_category text,p_body text,p_order bigint default null)
returns bigint language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); tid bigint;
begin
 if uid is null then raise exception 'AUTH'; end if;
 if char_length(trim(coalesce(p_subject,''))) not between 3 and 200 then raise exception 'BAD_SUBJECT'; end if;
 if char_length(trim(coalesce(p_body,''))) not between 1 and 5000 then raise exception 'BAD_MESSAGE'; end if;
 if p_category not in ('general','order','payment','wallet','account','technical') then raise exception 'BAD_CATEGORY'; end if;
 if p_order is not null and not exists(select 1 from public.orders where id=p_order and user_id=uid) then raise exception 'ORDER_NOT_FOUND'; end if;
 if (select count(*) from public.support_tickets where user_id=uid and status in ('open','in_progress','waiting_user'))>=10 then raise exception 'TOO_MANY_OPEN_TICKETS'; end if;
 insert into public.support_tickets(user_id,subject,category,order_id,last_message_at)
 values(uid,trim(p_subject),p_category,p_order,now()) returning id into tid;
 insert into public.support_messages(ticket_id,sender_id,is_staff,is_internal,body) values(tid,uid,false,false,trim(p_body));
 return tid;
end $$;

create or replace function public.reply_support_ticket(p_ticket bigint,p_body text,p_internal boolean default false)
returns bigint language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); staff boolean; tid bigint; mid bigint;
begin
 if uid is null then raise exception 'AUTH'; end if;
 staff:=public.has_permission('support.reply');
 if p_internal and not staff then raise exception 'FORBIDDEN'; end if;
 if char_length(trim(coalesce(p_body,''))) not between 1 and 5000 then raise exception 'BAD_MESSAGE'; end if;
 select id into tid from public.support_tickets t where t.id=p_ticket
  and (t.user_id=uid or (staff and public.has_permission('support.view'))) for update;
 if not found then raise exception 'TICKET_NOT_FOUND'; end if;
 if not staff and exists(select 1 from public.support_tickets where id=tid and status in ('resolved','archived')) then
   raise exception 'TICKET_CLOSED';
 end if;
 insert into public.support_messages(ticket_id,sender_id,is_staff,is_internal,body)
 values(tid,uid,staff,coalesce(p_internal,false),trim(p_body)) returning id into mid;
 update public.support_tickets set last_message_at=now(),
  status=case when staff and not p_internal then 'waiting_user' when not staff then 'open' else status end where id=tid;
 if not p_internal then
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
  select case when staff then t.user_id else null end,'info',
   case when staff then 'رد جديد من الدعم الفني' else 'رسالة جديدة في تذكرة دعم' end,
   case when staff then 'New support reply' else 'New support message' end,
   'التذكرة #'||t.id||' · '||left(trim(p_body),180),'Ticket #'||t.id||' · '||left(trim(p_body),180),
   case when staff then '/account/support/'||t.id else '/admin/support/'||t.id end
  from public.support_tickets t where t.id=tid;
 end if;
 return mid;
end $$;

create or replace function public.admin_update_ticket(p_ticket bigint,p_status text,p_priority text default null,p_assignee uuid default null)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.has_permission('support.reply') then raise exception 'FORBIDDEN'; end if;
 if p_status not in ('open','in_progress','waiting_user','resolved','archived') then raise exception 'BAD_STATUS'; end if;
 if p_priority is not null and p_priority not in ('low','normal','high','urgent') then raise exception 'BAD_PRIORITY'; end if;
 update public.support_tickets set status=p_status,priority=coalesce(p_priority,priority),assigned_to=p_assignee,
  closed_at=case when p_status in ('resolved','archived') then now() else null end where id=p_ticket;
 if not found then raise exception 'TICKET_NOT_FOUND'; end if;
 insert into public.admin_log(admin_id,action,details) values(auth.uid(),'support_ticket_updated',
 jsonb_build_object('ticket_id',p_ticket,'status',p_status,'priority',p_priority,'assignee',p_assignee));
end $$;

create or replace function public.mark_notification_read(p_id bigint)
returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'AUTH'; end if;
 update public.notifications set read_at=now() where id=p_id and user_id=auth.uid();
end $$;


-- The pricing screen from the previous phase calls this RPC; define it here to complete that path.
create or replace function public.admin_set_currency(p_code text,p_enabled boolean,p_default boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.has_permission('prices.manage') then raise exception 'FORBIDDEN'; end if;
 if p_code not in ('USD','SYP') then raise exception 'BAD_CURRENCY'; end if;
 if p_default and not p_enabled then raise exception 'DEFAULT_MUST_BE_ENABLED'; end if;
 if p_default then update public.supported_currencies set is_default=false where is_default=true; end if;
 update public.supported_currencies set enabled=p_enabled,is_default=p_default,updated_at=now() where code=p_code;
 if not found then raise exception 'CURRENCY_NOT_FOUND'; end if;
 if not exists(select 1 from public.supported_currencies where is_default=true and enabled=true) then
   update public.supported_currencies set is_default=true,enabled=true where code='USD';
 end if;
 insert into public.admin_log(admin_id,action,details)
 values(auth.uid(),'currency_updated',jsonb_build_object('code',p_code,'enabled',p_enabled,'is_default',p_default));
end $$;
revoke all on function public.admin_set_currency(text,boolean,boolean) from public,anon;
grant execute on function public.admin_set_currency(text,boolean,boolean) to authenticated;

-- Writes are exclusively through validated RPCs; retain existing read policies.
drop policy if exists tk_ins on public.support_tickets;
drop policy if exists msg_ins on public.support_messages;
drop policy if exists tk_upd on public.support_tickets;

revoke all on function public.refresh_customer_vip(uuid) from public,anon;
revoke all on function public.trg_refresh_vip_after_order() from public,anon;
revoke all on function public.admin_set_customer_vip(uuid,smallint,boolean,text) from public,anon;
revoke all on function public.admin_clear_customer_vip_override(uuid) from public,anon;
revoke all on function public.create_support_ticket(text,text,text,bigint) from public,anon;
revoke all on function public.reply_support_ticket(bigint,text,boolean) from public,anon;
revoke all on function public.admin_update_ticket(bigint,text,text,uuid) from public,anon;
revoke all on function public.mark_notification_read(bigint) from public,anon;
grant execute on function public.admin_set_customer_vip(uuid,smallint,boolean,text) to authenticated;
grant execute on function public.admin_clear_customer_vip_override(uuid) to authenticated;
grant execute on function public.create_support_ticket(text,text,text,bigint) to authenticated;
grant execute on function public.reply_support_ticket(bigint,text,boolean) to authenticated;
grant execute on function public.admin_update_ticket(bigint,text,text,uuid) to authenticated;
grant execute on function public.mark_notification_read(bigint) to authenticated;
commit;


-- ===== SOURCE: 010_admin_catalog_users.sql =====
-- TAIM STORE · Phase 9: admin catalog, CMS and user controls
-- Additive migration. No existing business rows are deleted.
begin;

alter table public.products
  add column if not exists image_url text,
  add column if not exists short_description_ar text not null default '',
  add column if not exists short_description_en text not null default '';

create index if not exists products_category_active_sort_idx
  on public.products(category_id,active,sort,id);
create index if not exists categories_parent_active_sort_idx
  on public.categories(parent_id,active,sort,id);
create index if not exists profiles_created_idx on public.profiles(created_at desc);

-- Extend the legacy is_admin-only catalog policies to permission-based staff roles.
drop policy if exists products_manage_select on public.products;
create policy products_manage_select on public.products for select to authenticated
 using (public.has_permission('products.manage'));
drop policy if exists products_manage_write on public.products;
create policy products_manage_write on public.products for all to authenticated
 using (public.has_permission('products.manage')) with check (public.has_permission('products.manage'));
drop policy if exists categories_manage_select on public.categories;
create policy categories_manage_select on public.categories for select to authenticated
 using (public.has_permission('products.manage'));
drop policy if exists categories_manage_write on public.categories;
create policy categories_manage_write on public.categories for all to authenticated
 using (public.has_permission('products.manage')) with check (public.has_permission('products.manage'));

drop policy if exists profiles_admin_view on public.profiles;
create policy profiles_admin_view on public.profiles for select to authenticated
 using (public.has_permission('users.view'));

insert into public.permissions(code,description) values
 ('users.view','عرض ملفات المستخدمين'),
 ('users.manage','تجميد الحسابات وإدارة حالة المستخدمين'),
 ('products.manage','إدارة المنتجات والأقسام'),
 ('cms.manage','إدارة البانرات ومحتوى الموقع'),
 ('reports.view','عرض مؤشرات وإحصائيات المتجر')
on conflict (code) do nothing;

insert into public.role_permissions(role_code,permission_code)
select 'super_admin',p.code from public.permissions p
where p.code in ('users.view','users.manage','products.manage','cms.manage','reports.view')
on conflict do nothing;

create or replace function public.admin_set_user_state(
 p_user uuid,p_banned boolean,p_frozen boolean,p_note text default ''
) returns void language plpgsql security definer set search_path=public as $$
declare target public.profiles;
begin
 if not public.has_permission('users.manage') then raise exception 'FORBIDDEN'; end if;
 if p_user is null or p_user=auth.uid() then raise exception 'INVALID_TARGET'; end if;
 select * into target from public.profiles where id=p_user for update;
 if not found then raise exception 'USER_NOT_FOUND'; end if;
 if target.is_admin or exists(select 1 from public.user_roles where user_id=p_user and role_code='super_admin') then
   raise exception 'CANNOT_CHANGE_SUPER_ADMIN_STATE';
 end if;
 update public.profiles set banned=coalesce(p_banned,false),frozen=coalesce(p_frozen,false),updated_at=now()
 where id=p_user;
 insert into public.admin_log(admin_id,action,details)
 values(auth.uid(),'user_state_changed',jsonb_build_object(
  'user_id',p_user,'banned',p_banned,'frozen',p_frozen,'note',left(coalesce(p_note,''),500))));
 if coalesce(p_banned,false) or coalesce(p_frozen,false) then
   insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
   values(p_user,'admin','تنبيه بخصوص حسابك','Account notice',
     case when p_banned then 'تم حظر الحساب.' else 'تم تجميد الحساب مؤقتاً.' end,
     case when p_banned then 'Your account has been banned.' else 'Your account has been temporarily frozen.' end,
     '/account');
 end if;
end $$;

revoke all on function public.admin_set_user_state(uuid,boolean,boolean,text) from public,anon;
grant execute on function public.admin_set_user_state(uuid,boolean,boolean,text) to authenticated;

commit;


-- ===== SOURCE: 011_admin_operations.sql =====
-- TAIM STORE Phase 10: admin operations. Additive migration; no business data is deleted.
begin;
insert into public.permissions(code,description) values
 ('orders.refund','استرداد الطلبات غير المكتملة'),('payments.review','مراجعة الإيداعات والسحوبات'),
 ('roles.manage','إدارة الأدوار والصلاحيات'),('settings.manage','إدارة إعدادات المتجر'),('logs.view','عرض سجلات النظام والمزودين'),
 ('orders.manage','إدارة حالات الطلبات')
on conflict (code) do nothing;
-- Core permissions are seeded for super_admin by migration 001; newer permission rows are added without delegating roles.manage.
-- settings.manage can administer settings without requiring the legacy is_admin flag.
grant select on public.settings to anon,authenticated;
grant insert,update on public.settings to authenticated;
revoke delete on public.settings from anon,authenticated;
drop policy if exists settings_adm on public.settings;
create policy settings_adm on public.settings for all to authenticated
 using (public.is_admin() or public.has_permission('settings.manage'))
 with check (public.is_admin() or public.has_permission('settings.manage'));
-- Read-only log access is permission based. Existing policies remain restrictive only if their predicates allow it.
drop policy if exists log_sel on public.admin_log;
create policy log_sel on public.admin_log for select to authenticated
 using (public.is_admin() or public.has_permission('logs.view'));
-- Defense in depth: the super_admin role is immutable, and roles.manage cannot be delegated.
create or replace function public.guard_role_permission_changes() returns trigger
language plpgsql set search_path=public as $$
declare r text; p text;
begin
 r:=case when tg_op='DELETE' then old.role_code else new.role_code end;
 p:=case when tg_op='DELETE' then old.permission_code else new.permission_code end;
 if r='super_admin' or (tg_op='UPDATE' and old.role_code='super_admin') then raise exception 'PROTECTED_ROLE'; end if;
 if p='roles.manage' or (tg_op='UPDATE' and old.permission_code='roles.manage') then raise exception 'PROTECTED_PERMISSION'; end if;
 if tg_op='DELETE' then return old; else return new; end if;
end $$;
drop trigger if exists role_permissions_guard on public.role_permissions;
create trigger role_permissions_guard before insert or update or delete on public.role_permissions
 for each row execute function public.guard_role_permission_changes();
-- Explicit role assignment RPC: never permit privilege escalation to super_admin or system-admin flags.
create or replace function public.admin_assign_role(p_user uuid,p_role text,p_grant boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.has_permission('roles.manage') then raise exception 'FORBIDDEN'; end if;
 if p_user is null or p_role is null or p_role !~ '^[a-z_]{3,30}$' then raise exception 'BAD_INPUT'; end if;
 if p_role='super_admin' then raise exception 'PROTECTED_ROLE'; end if;
 if not exists(select 1 from public.roles where code=p_role) then raise exception 'NO_ROLE'; end if;
 if exists(select 1 from public.profiles where id=p_user and is_admin)
    or exists(select 1 from public.user_roles where user_id=p_user and role_code='super_admin') then raise exception 'PROTECTED_USER'; end if;
 if p_grant then
  insert into public.user_roles(user_id,role_code,granted_by) values(p_user,p_role,auth.uid()) on conflict do nothing;
 else
  delete from public.user_roles where user_id=p_user and role_code=p_role;
 end if;
 insert into public.admin_log(admin_id,action,details) values(auth.uid(),'assign_role',jsonb_build_object('user_id',p_user,'role',p_role,'granted',p_grant));
end $$;
revoke execute on function public.admin_assign_role(uuid,text,boolean) from public,anon;
grant execute on function public.admin_assign_role(uuid,text,boolean) to authenticated;
commit;


-- ===== SOURCE: 012_storage_catalog_security.sql =====
-- TAIM STORE Phase 11: catalog image storage and deposit-proof cleanup permissions.
-- Additive only; does not remove or rewrite existing objects or financial records.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('product-images','product-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true,file_size_limit=5242880,
 allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists product_images_public_read on storage.objects;
create policy product_images_public_read on storage.objects for select to anon,authenticated
 using (bucket_id='product-images');
drop policy if exists product_images_admin_insert on storage.objects;
create policy product_images_admin_insert on storage.objects for insert to authenticated
 with check (bucket_id='product-images' and (storage.foldername(name))[1]='catalog'
   and public.has_permission('products.manage'));
drop policy if exists product_images_admin_delete on storage.objects;
create policy product_images_admin_delete on storage.objects for delete to authenticated
 using (bucket_id='product-images' and (storage.foldername(name))[1]='catalog'
   and public.has_permission('products.manage'));

-- The deposit form already removes an uploaded proof if the database transaction fails.
-- Allow only the owning user to clean up their own proof object.
drop policy if exists deposit_proofs_delete_own on storage.objects;
create policy deposit_proofs_delete_own on storage.objects for delete to authenticated
 using (bucket_id='deposit-proofs' and (storage.foldername(name))[1]=auth.uid()::text);
commit;


-- ===== SOURCE: 013_rbac_privilege_escalation_guard.sql =====
-- TAIM STORE Phase 13: close direct-table privilege escalation paths.
-- Additive migration. Existing assignments are not deleted or rewritten.
begin;

create or replace function public.guard_user_role_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_user uuid;
  target_role text;
begin
  target_user := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
  target_role := case when tg_op = 'DELETE' then old.role_code else new.role_code end;

  -- super_admin is only provisioned out-of-band by a trusted database operator.
  if target_role = 'super_admin' then
    raise exception 'PROTECTED_ROLE';
  end if;

  -- Never add/remove/change role assignments on a root administrator account.
  if exists (
    select 1 from public.profiles p
    where p.id = target_user and p.is_admin = true
  ) or exists (
    select 1 from public.user_roles ur
    where ur.user_id = target_user and ur.role_code = 'super_admin'
  ) then
    raise exception 'PROTECTED_USER';
  end if;

  if tg_op = 'UPDATE' and old.user_id is distinct from new.user_id and (
    exists (select 1 from public.profiles p where p.id = old.user_id and p.is_admin = true) or
    exists (select 1 from public.user_roles ur where ur.user_id = old.user_id and ur.role_code = 'super_admin')
  ) then
    raise exception 'PROTECTED_USER';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists user_roles_guard on public.user_roles;
create trigger user_roles_guard
before insert or update or delete on public.user_roles
for each row execute function public.guard_user_role_changes();
revoke all on function public.guard_user_role_changes() from public, anon, authenticated;

-- Role assignment writes must go through the audited SECURITY DEFINER RPC.
revoke insert, update, delete on public.user_roles from authenticated;

-- Keep the role-assignment RPC aligned with the direct-table guard.
create or replace function public.admin_assign_role(p_user uuid,p_role text,p_grant boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.has_permission('roles.manage') then raise exception 'FORBIDDEN'; end if;
 if p_user is null or p_role is null or p_role !~ '^[a-z_]{3,30}$' then raise exception 'BAD_INPUT'; end if;
 if p_role='super_admin' then raise exception 'PROTECTED_ROLE'; end if;
 if not exists(select 1 from public.roles where code=p_role) then raise exception 'NO_ROLE'; end if;
 if exists(select 1 from public.profiles where id=p_user and is_admin)
    or exists(select 1 from public.user_roles where user_id=p_user and role_code='super_admin') then raise exception 'PROTECTED_USER'; end if;
 if p_grant then
  insert into public.user_roles(user_id,role_code,granted_by) values(p_user,p_role,auth.uid()) on conflict do nothing;
 else
  delete from public.user_roles where user_id=p_user and role_code=p_role;
 end if;
 insert into public.admin_log(admin_id,action,details) values(auth.uid(),'assign_role',jsonb_build_object('user_id',p_user,'role',p_role,'granted',p_grant));
end $$;
revoke execute on function public.admin_assign_role(uuid,text,boolean) from public,anon;
grant execute on function public.admin_assign_role(uuid,text,boolean) to authenticated;

commit;


-- ===== SOURCE: 014_merchant_api.sql =====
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


-- ===== SOURCE: 015_financial_integrity_hardening.sql =====
-- TAIM STORE · Phase 18: financial integrity hardening
-- Additive function replacements only. No table rebuilds, data deletion, or balance backfills.
begin;

-- A rejected withdrawal is reversed exactly once and records the resulting wallet balance.
create or replace function public.admin_review_withdrawal(
  p_id bigint, p_status text, p_note text default null
) returns void
language plpgsql security definer set search_path=public as $$
declare
  w public.withdrawals;
  new_balance numeric(14,3);
  reversal_key text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('payments.review') then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('paid','rejected') then raise exception 'BAD_STATUS'; end if;

  select * into w from public.withdrawals where id=p_id and status='pending' for update;
  if not found then raise exception 'NOT_PENDING'; end if;

  if p_status='rejected' then
    reversal_key := 'withdrawal-reversal:' || w.id::text;
    if exists(select 1 from public.ledger where idempotency_key=reversal_key) then
      raise exception 'REVERSAL_LEDGER_EXISTS';
    end if;
    update public.profiles set balance=balance+w.amount
      where id=w.user_id returning balance into new_balance;
    if not found then raise exception 'USER_NOT_FOUND'; end if;
    insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
      values(w.user_id,'refund',w.amount,new_balance,'withdrawal',w.id::text,
        'إرجاع سحب مرفوض #'||w.id,reversal_key);
  end if;

  update public.withdrawals set status=p_status,note=left(coalesce(p_note,''),500),
    reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
  insert into public.admin_log(admin_id,action,details)
    values(auth.uid(),'review_withdrawal',jsonb_build_object('id',p_id,'status',p_status));
end $$;
revoke all on function public.admin_review_withdrawal(bigint,text,text) from public,anon;
grant execute on function public.admin_review_withdrawal(bigint,text,text) to authenticated;

-- Refunds fail closed if a refund ledger entry already exists; the row lock serializes reviewers.
create or replace function public.refund_order(p_order bigint,p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare
  o public.orders;
  new_balance numeric(14,3);
  refund_key text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('orders.refund') then raise exception 'FORBIDDEN'; end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  if o.status in ('refunded','rejected','cancelled') then raise exception 'ALREADY_REFUNDED'; end if;
  if o.status in ('completed','done') then raise exception 'ALREADY_COMPLETED'; end if;
  if o.price is null or o.price<=0 then raise exception 'INVALID_REFUND_AMOUNT'; end if;

  refund_key := 'refund:'||o.id::text;
  if exists(select 1 from public.ledger where idempotency_key=refund_key) then
    raise exception 'REFUND_LEDGER_EXISTS';
  end if;
  update public.profiles set balance=balance+o.price
    where id=o.user_id returning balance into new_balance;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
    values(o.user_id,'refund',o.price,new_balance,'order',o.id::text,
      coalesce(p_note,'استرجاع طلب #'||o.id),refund_key);
  update public.orders set status='refunded',note=coalesce(p_note,note),updated_at=now() where id=o.id;
  perform public.log_admin('refund_order',jsonb_build_object('id',o.id,'amount',o.price));
end $$;
revoke all on function public.refund_order(bigint,text) from public,anon;
grant execute on function public.refund_order(bigint,text) to authenticated;

-- Keep the customer withdrawal request atomic and validate its free-form payment details server-side.
create or replace function public.request_withdrawal(p_amount numeric,p_method text,p_account text)
returns bigint language plpgsql security definer set search_path=public as $$
declare
  uid uuid:=auth.uid();
  pf public.profiles;
  wid bigint;
  new_balance numeric(14,3);
  method_value text:=left(trim(coalesce(p_method,'')),80);
  account_value text:=trim(coalesce(p_account,''));
begin
  if uid is null then raise exception 'AUTH'; end if;
  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if p_amount is null or p_amount<=0 or p_amount>1000000000 then raise exception 'BAD_AMOUNT'; end if;
  if char_length(method_value)<2 or char_length(account_value) not between 3 and 300 then raise exception 'BAD_PAYOUT_DETAILS'; end if;
  if pf.balance<p_amount then raise exception 'LOW_BALANCE'; end if;
  if (select count(*) from public.withdrawals where user_id=uid and status='pending')>=3 then
    raise exception 'TOO_MANY_PENDING';
  end if;

  update public.profiles set balance=balance-round(p_amount,3)
    where id=uid returning balance into new_balance;
  insert into public.withdrawals(user_id,amount,method,account_info)
    values(uid,round(p_amount,3),method_value,account_value) returning id into wid;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
    values(uid,'withdrawal',-round(p_amount,3),new_balance,'withdrawal',wid::text,
      'طلب سحب #'||wid,'withdrawal:'||wid::text);
  return wid;
end $$;
revoke all on function public.request_withdrawal(numeric,text,text) from public,anon;
grant execute on function public.request_withdrawal(numeric,text,text) to authenticated;

-- Top-up approval must never silently ignore a duplicate ledger key after changing the balance.
create or replace function public.admin_review_topup_v2(
  p_id bigint,p_approve boolean,p_note text default null
) returns void language plpgsql security definer set search_path=public as $$
declare
  t public.topups;
  new_balance numeric(14,3);
  topup_key text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('payments.review') then raise exception 'FORBIDDEN'; end if;
  select * into t from public.topups where id=p_id and status='pending' for update;
  if not found then raise exception 'NOT_PENDING'; end if;
  if t.credit is null or t.credit<=0 then raise exception 'INVALID_CREDIT'; end if;

  if p_approve then
    topup_key := 'topup:'||t.id::text;
    if exists(select 1 from public.ledger where idempotency_key=topup_key) then
      raise exception 'TOPUP_LEDGER_EXISTS';
    end if;
    update public.profiles set balance=balance+t.credit
      where id=t.user_id returning balance into new_balance;
    if not found then raise exception 'USER_NOT_FOUND'; end if;
    update public.topups set status='approved',note=left(coalesce(p_note,''),500),
      reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
    insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
      values(t.user_id,'topup',t.credit,new_balance,'topup',t.id::text,
        'إيداع #'||t.id||' عبر '||t.method_name,topup_key);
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
revoke all on function public.admin_review_topup_v2(bigint,boolean,text) from public,anon;
grant execute on function public.admin_review_topup_v2(bigint,boolean,text) to authenticated;

commit;


-- ===== SOURCE: 016_provider_payment_methods.sql =====
-- TAIM STORE Phase 19: configurable provider-backed wallet payment methods.
-- Additive only. Existing manual payment methods and top-up records are preserved.
begin;

alter table public.topup_methods
  add column if not exists provider_id int references public.providers(id) on delete set null,
  add column if not exists payment_config jsonb not null default '{}'::jsonb;

alter table public.topups
  add column if not exists provider_id int references public.providers(id) on delete set null,
  add column if not exists provider_ref text,
  add column if not exists payment_url text;

create unique index if not exists topups_provider_reference_uq
  on public.topups(provider_id, provider_ref)
  where provider_id is not null and provider_ref is not null;

-- Staff permissions must be sufficient to configure the payment/provider records they manage.
drop policy if exists topup_methods_manage_permission on public.topup_methods;
create policy topup_methods_manage_permission on public.topup_methods for all to authenticated
  using (public.has_permission('payments.review')) with check (public.has_permission('payments.review'));
drop policy if exists providers_manage_permission on public.providers;
create policy providers_manage_permission on public.providers for all to authenticated
  using (public.has_permission('providers.manage')) with check (public.has_permission('providers.manage'));
drop policy if exists providers_select_for_products on public.providers;
create policy providers_select_for_products on public.providers for select to authenticated
  using (public.has_permission('products.manage'));
drop policy if exists providers_select_for_payments on public.providers;
create policy providers_select_for_payments on public.providers for select to authenticated
  using (public.has_permission('payments.review'));
drop policy if exists provider_products_select_for_products on public.provider_products;
create policy provider_products_select_for_products on public.provider_products for select to authenticated
  using (public.has_permission('products.manage'));

create table if not exists public.deposit_webhook_events (
  id bigserial primary key,
  provider_id int not null references public.providers(id) on delete restrict,
  event_id text not null,
  topup_id bigint references public.topups(id) on delete restrict,
  received_at timestamptz not null default now(),
  unique(provider_id,event_id)
);
alter table public.deposit_webhook_events enable row level security;
revoke all on public.deposit_webhook_events from anon, authenticated;
grant all on public.deposit_webhook_events to service_role;

-- Creates a pending top-up only after the external provider has returned a payment reference and URL.
create or replace function public.submit_automatic_topup(
  p_user_id uuid, p_method int, p_amount numeric, p_idem text, p_provider_ref text, p_payment_url text
) returns bigint
language plpgsql security definer set search_path=public as $$
declare
  uid uuid:=p_user_id; pf public.profiles; m public.topup_methods;
  tid bigint; credit_usd numeric(14,3); rate numeric(18,6):=1; txn_value text;
begin
  -- This RPC is service-role only. The client cannot invent a provider reference or payment URL.
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
  if uid is null then raise exception 'AUTH'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_IDEM'; end if;
  if p_provider_ref is null or char_length(p_provider_ref) not between 3 and 200 then raise exception 'BAD_PROVIDER_REFERENCE'; end if;
  if p_payment_url is null or p_payment_url !~ '^https://' or char_length(p_payment_url)>2000 then raise exception 'BAD_PAYMENT_URL'; end if;

  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin then raise exception 'MAINT'; end if;
  select id into tid from public.topups where user_id=uid and idempotency_key=p_idem;
  if found then return tid; end if;

  select * into m from public.topup_methods where id=p_method and active for share;
  if not found or m.payment_mode<>'automatic' or m.provider_id is null then raise exception 'AUTOMATIC_METHOD_NOT_CONFIGURED'; end if;
  if not exists(select 1 from public.providers where id=m.provider_id and active) then raise exception 'PROVIDER_DISABLED'; end if;
  if p_amount is null or p_amount<m.min_amount or (m.max_amount is not null and p_amount>m.max_amount) then raise exception 'BAD_AMOUNT'; end if;
  if (select count(*) from public.topups where user_id=uid and status='pending')>=5 then raise exception 'TOO_MANY_PENDING'; end if;

  if m.currency='SYP' then
    select er.rate into rate from public.exchange_rates er
      where er.base_currency='USD' and er.quote_currency='SYP'
      order by er.effective_at desc,er.id desc limit 1;
    if rate is null or rate<=0 then raise exception 'EXCHANGE_RATE_MISSING'; end if;
    credit_usd:=round(p_amount/rate,3);
  else
    credit_usd:=round(p_amount,3);
  end if;
  if credit_usd<=0 then raise exception 'BAD_AMOUNT'; end if;
  txn_value:='API'||upper(substr(md5(uid::text||':'||p_idem),1,32));
  insert into public.topups(user_id,method_id,method_name,txn,amount,credit,currency_code,exchange_rate_snapshot,
    idempotency_key,status,provider_id,provider_ref,payment_url,note)
  values(uid,m.id,m.name,txn_value,p_amount,credit_usd,m.currency,rate,p_idem,'pending',m.provider_id,p_provider_ref,p_payment_url,
    'تم إنشاء رابط الدفع عبر مزود API؛ بانتظار تأكيد الدفع من Webhook موثّق')
  returning id into tid;
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
  values(uid,'deposit','تم إنشاء طلب الدفع','Payment request created',
    'تم إنشاء طلب الإيداع #'||tid||'. أكمل الدفع من الرابط، وسيتم تحديث الرصيد بعد تأكيد المزود.','Deposit #'||tid||' was created. Complete payment using the link; wallet credit follows provider confirmation.','/account/wallet');
  return tid;
end $$;
revoke all on function public.submit_automatic_topup(uuid,int,numeric,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_automatic_topup(uuid,int,numeric,text,text,text) to service_role;

-- Only the trusted webhook route (service role) can settle provider-backed deposits.
create or replace function public.complete_automatic_topup(
  p_provider_id int, p_provider_ref text, p_event_id text, p_amount numeric, p_currency text
) returns bigint
language plpgsql security definer set search_path=public as $$
declare t public.topups; new_balance numeric(14,3); event_row bigint; original_topup_id bigint;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
  if p_provider_id is null or p_provider_ref is null or p_event_id is null or char_length(p_event_id) not between 1 and 200 then raise exception 'BAD_EVENT'; end if;
  select * into t from public.topups where provider_id=p_provider_id and provider_ref=p_provider_ref for update;
  if not found then raise exception 'TOPUP_NOT_FOUND'; end if;
  insert into public.deposit_webhook_events(provider_id,event_id,topup_id)
    values(p_provider_id,p_event_id,t.id) on conflict(provider_id,event_id) do nothing returning id into event_row;
  if event_row is null then
    select topup_id into original_topup_id from public.deposit_webhook_events where provider_id=p_provider_id and event_id=p_event_id;
    return original_topup_id;
  end if;
  if t.status='approved' then return t.id; end if;
  if t.status<>'pending' then raise exception 'TOPUP_NOT_PENDING'; end if;
  if round(coalesce(p_amount,-1),3)<>round(t.amount,3) or upper(coalesce(p_currency,''))<>upper(t.currency_code) then raise exception 'PAYMENT_AMOUNT_MISMATCH'; end if;
  if exists(select 1 from public.ledger where idempotency_key='topup:'||t.id::text) then raise exception 'TOPUP_LEDGER_EXISTS'; end if;
  update public.profiles set balance=balance+t.credit where id=t.user_id returning balance into new_balance;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  update public.topups set status='approved',reviewed_at=now(),note='تم تأكيد الدفع تلقائياً من Webhook موثّق' where id=t.id;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
    values(t.user_id,'topup',t.credit,new_balance,'topup',t.id::text,'إيداع API #'||t.id,'topup:'||t.id::text);
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
    values(t.user_id,'success','تم تأكيد الإيداع','Deposit confirmed','تمت إضافة '||t.credit||' USD إلى محفظتك.','Your wallet was credited with '||t.credit||' USD.','/account/wallet');
  return t.id;
end $$;
revoke all on function public.complete_automatic_topup(int,text,text,numeric,text) from public,anon,authenticated;
grant execute on function public.complete_automatic_topup(int,text,text,numeric,text) to service_role;

commit;


-- ===== SOURCE: 017_store_images.sql =====
-- TAIM STORE · Phase 21 · صور الأقسام ووسائل الإيداع (اختيارية)
-- آمن لإعادة التشغيل. الصفحات العامة تعمل حتى قبل تشغيله (تعرض الإيموجي والتدرج بدل الصورة).
alter table public.categories    add column if not exists image_url text;
alter table public.topup_methods add column if not exists image_url text;
