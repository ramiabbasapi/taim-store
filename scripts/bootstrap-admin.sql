-- TAIM STORE: one-time initial administrator bootstrap.
-- Run only in Supabase SQL Editor as the project owner.
-- Replace the placeholder with the exact, already-confirmed Auth email.
do $$
declare
  target_email text := lower(trim('REPLACE_WITH_ADMIN_EMAIL@example.com'));
  target_user uuid;
  super_admin_role bigint;
begin
  if target_email = 'replace_with_admin_email@example.com'
     or target_email not like '%@%' then
    raise exception 'Replace the placeholder with the exact administrator email first.';
  end if;

  select id into target_user
  from auth.users
  where lower(email) = target_email and email_confirmed_at is not null;

  if target_user is null then
    raise exception 'No confirmed Supabase Auth user found. Register and confirm the email first.';
  end if;

  if exists(select 1 from public.profiles where is_admin and id <> target_user) then
    raise exception 'Another primary administrator already exists; refusing to replace it.';
  end if;

  select id into super_admin_role from public.roles where code = 'super_admin';
  if super_admin_role is null then
    raise exception 'The super_admin role is missing from the database.';
  end if;

  insert into public.profiles(id,name,email,is_admin)
  select u.id,
         coalesce(nullif(u.raw_user_meta_data->>'name',''),split_part(u.email,'@',1)),
         u.email,
         true
  from auth.users u
  where u.id = target_user
  on conflict (id) do update
    set is_admin = true, email = excluded.email;

  insert into public.user_roles(user_id,role_id,granted_by)
  values(target_user,super_admin_role,target_user)
  on conflict(user_id,role_id) do nothing;
end
$$;

select p.id,p.name,p.email,p.is_admin,r.code as role
from public.profiles p
left join public.user_roles ur on ur.user_id=p.id
left join public.roles r on r.id=ur.role_id
where lower(p.email)=lower('REPLACE_WITH_ADMIN_EMAIL@example.com');
