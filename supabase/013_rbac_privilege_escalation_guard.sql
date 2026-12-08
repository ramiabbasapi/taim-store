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
