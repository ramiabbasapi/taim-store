-- Run manually on STAGING after migration 013. Entire test rolls back.
begin;
do $$
declare
  root_user uuid;
  ordinary_user uuid;
  test_role text := 'phase13_guard_test';
begin
  select id into root_user from public.profiles where is_admin = true limit 1;
  select id into ordinary_user from public.profiles where is_admin = false limit 1;

  if root_user is null or ordinary_user is null then
    raise notice 'SKIPPED: staging needs one is_admin profile and one ordinary profile';
    return;
  end if;

  insert into public.roles(code,name_ar,name_en,is_system)
  values(test_role,'اختبار مؤقت','Temporary test',false)
  on conflict (code) do nothing;

  begin
    insert into public.user_roles(user_id,role_code) values(ordinary_user,'super_admin');
    raise exception 'TEST FAILED: super_admin assignment was accepted';
  exception when others then
    if sqlerrm <> 'PROTECTED_ROLE' then raise; end if;
  end;

  begin
    insert into public.user_roles(user_id,role_code) values(root_user,test_role);
    raise exception 'TEST FAILED: role assignment to is_admin user was accepted';
  exception when others then
    if sqlerrm <> 'PROTECTED_USER' then raise; end if;
  end;

  insert into public.user_roles(user_id,role_code) values(ordinary_user,test_role);
  begin
    update public.user_roles set role_code='super_admin'
    where user_id=ordinary_user and role_code=test_role;
    raise exception 'TEST FAILED: role escalation through UPDATE was accepted';
  exception when others then
    if sqlerrm <> 'PROTECTED_ROLE' then raise; end if;
  end;

  delete from public.user_roles where user_id=ordinary_user and role_code=test_role;
  delete from public.roles where code=test_role;
  raise notice 'PASS: direct INSERT, protected-user assignment and UPDATE escalation were blocked';
end $$;
rollback;
