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
