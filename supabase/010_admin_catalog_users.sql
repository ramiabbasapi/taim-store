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
