begin;

alter table public.profiles add column if not exists identity_verified boolean not null default false,
  add column if not exists identity_verified_at timestamptz;
create table if not exists public.identity_verifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  document_type text not null check(document_type in ('national_id','syrian_id','passport','driving_license','other')),
  national_id text not null check(length(national_id) between 3 and 80),
  full_name text not null check(length(full_name) between 2 and 160),
  additional_info text not null default '' check(length(additional_info)<=1000),
  front_path text not null, back_path text not null, selfie_path text not null,
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  review_note text, reviewed_by uuid references public.profiles(id), reviewed_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint identity_front_owner_path check(front_path like user_id::text || '/%'),
  constraint identity_back_owner_path check(back_path like user_id::text || '/%'),
  constraint identity_selfie_owner_path check(selfie_path like user_id::text || '/%')
);
create index if not exists identity_verifications_user_created_idx on public.identity_verifications(user_id,created_at desc);
create index if not exists identity_verifications_status_created_idx on public.identity_verifications(status,created_at desc);
alter table public.identity_verifications enable row level security;
drop policy if exists identity_verifications_staff_read on public.identity_verifications;
create policy identity_verifications_staff_read on public.identity_verifications for select to authenticated
using((select private.has_permission('users.manage')) or (select private.is_admin()));
revoke all on public.identity_verifications from anon,authenticated;
grant select on public.identity_verifications to authenticated;
grant all on public.identity_verifications to service_role;

create or replace function public.get_my_identity_status()
returns table(status text,submitted_at timestamptz,review_note text,identity_verified boolean,identity_verified_at timestamptz)
language sql stable security definer set search_path=pg_catalog,public
as $$
select coalesce((select iv.status from public.identity_verifications iv where iv.user_id=auth.uid() order by iv.created_at desc limit 1),'not_submitted'),
(select iv.created_at from public.identity_verifications iv where iv.user_id=auth.uid() order by iv.created_at desc limit 1),
(select iv.review_note from public.identity_verifications iv where iv.user_id=auth.uid() order by iv.created_at desc limit 1),
coalesce((select p.identity_verified from public.profiles p where p.id=auth.uid()),false),
(select p.identity_verified_at from public.profiles p where p.id=auth.uid());
$$;
revoke all on function public.get_my_identity_status() from public,anon;
grant execute on function public.get_my_identity_status() to authenticated;

create or replace function public.submit_identity_verification(p_document_type text,p_national_id text,p_full_name text,p_additional_info text,p_front_path text,p_back_path text,p_selfie_path text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public
as $$
declare uid uuid:=auth.uid(); latest_status text; new_id uuid;
begin
 if uid is null then raise exception 'AUTHENTICATION_REQUIRED'; end if;
 if p_document_type not in ('national_id','syrian_id','passport','driving_license','other')
 or length(trim(coalesce(p_national_id,''))) not between 3 and 80
 or length(trim(coalesce(p_full_name,''))) not between 2 and 160
 or length(coalesce(p_additional_info,''))>1000 then raise exception 'INVALID_IDENTITY_DATA'; end if;
 if p_front_path !~ ('^'||uid::text||'/[0-9a-f-]{36}/front[.] (jpg|png|webp)$')
 or p_back_path !~ ('^'||uid::text||'/[0-9a-f-]{36}/back[.](jpg|png|webp)$')
 or p_selfie_path !~ ('^'||uid::text||'/[0-9a-f-]{36}/selfie[.](jpg|png|webp)$') then raise exception 'INVALID_IDENTITY_FILES'; end if;
 if coalesce((select identity_verified from public.profiles where id=uid),false) then raise exception 'ALREADY_VERIFIED'; end if;
 select status into latest_status from public.identity_verifications where user_id=uid order by created_at desc limit 1;
 if latest_status='pending' then raise exception 'VERIFICATION_ALREADY_PENDING'; end if;
 insert into public.identity_verifications(user_id,document_type,national_id,full_name,additional_info,front_path,back_path,selfie_path)
 values(uid,p_document_type,trim(p_national_id),trim(p_full_name),coalesce(trim(p_additional_info),''),p_front_path,p_back_path,p_selfie_path)
 returning id into new_id;
 return new_id;
end $$;
revoke all on function public.submit_identity_verification(text,text,text,text,text,text,text) from public,anon;
grant execute on function public.submit_identity_verification(text,text,text,text,text,text,text) to authenticated;

create or replace function public.admin_review_identity_verification(p_id uuid,p_approve boolean,p_note text default '')
returns void language plpgsql security definer set search_path=pg_catalog,public,private
as $$
declare row_data public.identity_verifications%rowtype; admin_uid uuid:=auth.uid();
begin
 if admin_uid is null or not private.has_permission('users.manage') then raise exception 'FORBIDDEN'; end if;
 select * into row_data from public.identity_verifications where id=p_id for update;
 if not found or row_data.status<>'pending' then raise exception 'NOT_PENDING'; end if;
 update public.identity_verifications set status=case when p_approve then 'approved' else 'rejected' end,
 review_note=left(coalesce(trim(p_note),''),500),reviewed_by=admin_uid,reviewed_at=now(),updated_at=now() where id=p_id;
 update public.profiles set identity_verified=p_approve,identity_verified_at=case when p_approve then now() else null end,updated_at=now() where id=row_data.user_id;
 insert into public.admin_log(admin_id,action,details) values(admin_uid,
 case when p_approve then 'identity_verification_approved' else 'identity_verification_rejected' end,
 jsonb_build_object('verification_id',p_id,'user_id',row_data.user_id,'note',left(coalesce(trim(p_note),''),500)));
 insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
 values(row_data.user_id,'security',case when p_approve then 'تم توثيق هويتك' else 'تعذر قبول طلب توثيق الهوية' end,
 case when p_approve then 'Identity verified' else 'Identity verification rejected' end,
 case when p_approve then 'تمت مراجعة مستنداتك والموافقة على توثيق حسابك.' else 'تم رفض طلب التوثيق. السبب: '||left(coalesce(trim(p_note),'يرجى مراجعة الإدارة'),500) end,
 case when p_approve then 'Your identity verification was approved.' else 'Your verification request was rejected. Please review the note.' end,'/account/security');
end $$;
revoke all on function public.admin_review_identity_verification(uuid,boolean,text) from public,anon;
grant execute on function public.admin_review_identity_verification(uuid,boolean,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('identity-documents','identity-documents',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists identity_documents_insert_own on storage.objects;
create policy identity_documents_insert_own on storage.objects for insert to authenticated
with check(bucket_id='identity-documents' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists identity_documents_read_own_or_staff on storage.objects;
create policy identity_documents_read_own_or_staff on storage.objects for select to authenticated
using(bucket_id='identity-documents' and ((storage.foldername(name))[1]=auth.uid()::text or (select private.has_permission('users.manage')) or (select private.is_admin())));
drop policy if exists identity_documents_delete_own_or_staff on storage.objects;
create policy identity_documents_delete_own_or_staff on storage.objects for delete to authenticated
using(bucket_id='identity-documents' and ((storage.foldername(name))[1]=auth.uid()::text or (select private.has_permission('users.manage')) or (select private.is_admin())));

create table if not exists public.verification_deposit_settings(
 verification_status text primary key check(verification_status in ('verified','unverified','pending')),
 configured boolean not null default false,updated_at timestamptz not null default now(),updated_by uuid references public.profiles(id));
create table if not exists public.verification_deposit_methods(
 verification_status text not null references public.verification_deposit_settings(verification_status) on delete cascade,
 method_id bigint not null references public.topup_methods(id) on delete cascade,
 enabled boolean not null default false,updated_at timestamptz not null default now(),primary key(verification_status,method_id));
insert into public.verification_deposit_settings(verification_status,configured) values('verified',false),('unverified',false),('pending',false) on conflict(verification_status) do nothing;
alter table public.verification_deposit_settings enable row level security;
alter table public.verification_deposit_methods enable row level security;
drop policy if exists verification_deposit_settings_read on public.verification_deposit_settings;
create policy verification_deposit_settings_read on public.verification_deposit_settings for select to authenticated using(true);
drop policy if exists verification_deposit_settings_manage on public.verification_deposit_settings;
create policy verification_deposit_settings_manage on public.verification_deposit_settings for all to authenticated
using((select private.has_permission('finance.manage')) or (select private.is_admin())) with check((select private.has_permission('finance.manage')) or (select private.is_admin()));
drop policy if exists verification_deposit_methods_read on public.verification_deposit_methods;
create policy verification_deposit_methods_read on public.verification_deposit_methods for select to authenticated using(true);
drop policy if exists verification_deposit_methods_manage on public.verification_deposit_methods;
create policy verification_deposit_methods_manage on public.verification_deposit_methods for all to authenticated
using((select private.has_permission('finance.manage')) or (select private.is_admin())) with check((select private.has_permission('finance.manage')) or (select private.is_admin()));

create or replace function public.identity_status_for_user(p_user_id uuid)
returns text language sql stable security definer set search_path=pg_catalog,public
as $$ select case when coalesce((select identity_verified from public.profiles where id=p_user_id),false) then 'verified'
when (select status from public.identity_verifications where user_id=p_user_id order by created_at desc limit 1)='pending' then 'pending' else 'unverified' end $$;
revoke all on function public.identity_status_for_user(uuid) from public,anon,authenticated;
grant execute on function public.identity_status_for_user(uuid) to service_role;
create or replace function public.is_deposit_method_allowed(p_user_id uuid,p_method_id bigint)
returns boolean language plpgsql stable security definer set search_path=pg_catalog,public
as $$
declare v_status text; v_configured boolean;
begin
 v_status:=public.identity_status_for_user(p_user_id);
 select configured into v_configured from public.verification_deposit_settings where verification_status=v_status;
 if not coalesce(v_configured,false) then return true; end if;
 return exists(select 1 from public.verification_deposit_methods where verification_status=v_status and method_id=p_method_id and enabled);
end $$;
revoke all on function public.is_deposit_method_allowed(uuid,bigint) from public,anon,authenticated;
grant execute on function public.is_deposit_method_allowed(uuid,bigint) to service_role;
create or replace function public.enforce_verification_deposit_method()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $$
begin
 if not public.is_deposit_method_allowed(new.user_id,new.method_id) then raise exception 'DEPOSIT_METHOD_NOT_ALLOWED_FOR_VERIFICATION'; end if;
 return new;
end $$;
drop trigger if exists topups_verification_method_guard on public.topups;
create trigger topups_verification_method_guard before insert on public.topups for each row execute function public.enforce_verification_deposit_method();
create or replace function public.get_my_identity_badge()
returns boolean language sql stable security definer set search_path=pg_catalog,public
as $$ select coalesce((select identity_verified from public.profiles where id=auth.uid()),false) $$;
revoke all on function public.get_my_identity_badge() from public,anon;
grant execute on function public.get_my_identity_badge() to authenticated;
commit;
