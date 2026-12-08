-- TAIM STORE: one-time initial administrator bootstrap.
-- 1) Register the intended administrator through the normal /register page.
-- 2) Confirm the email in Supabase Auth.
-- 3) Replace the email below with that exact address and run this script in Supabase SQL Editor.
-- Never expose the Supabase service-role key or grant admin from a public signup form.
do $$
declare
  target_email text := lower(trim('REPLACE_WITH_ADMIN_EMAIL@example.com'));
  target_user uuid;
begin
  if target_email = 'replace_with_admin_email@example.com' or target_email not like '%@%' then
    raise exception 'Replace the placeholder with the exact administrator email first.';
  end if;
  select id into target_user from auth.users where lower(email) = target_email and email_confirmed_at is not null;
  if target_user is null then
    raise exception 'No confirmed Supabase Auth user found for the supplied email. Register and confirm it first.';
  end if;
  insert into public.profiles(id,name,email,is_admin)
  select u.id, coalesce(nullif(u.raw_user_meta_data->>'name',''), split_part(u.email,'@',1)), u.email, true
  from auth.users u where u.id = target_user
  on conflict (id) do update set is_admin = true, email = excluded.email;
end $$;

-- Verification: this must return exactly one row with is_admin = true.
select id, name, email, is_admin from public.profiles
where lower(email) = lower('REPLACE_WITH_ADMIN_EMAIL@example.com');
