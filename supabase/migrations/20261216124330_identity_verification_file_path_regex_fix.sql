create or replace function public.submit_identity_verification(
 p_document_type text,p_national_id text,p_full_name text,p_additional_info text,
 p_front_path text,p_back_path text,p_selfie_path text
) returns uuid language plpgsql security definer set search_path=pg_catalog,public
as $$
declare uid uuid:=auth.uid(); latest_status text; new_id uuid;
begin
 if uid is null then raise exception 'AUTHENTICATION_REQUIRED'; end if;
 if p_document_type not in ('national_id','syrian_id','passport','driving_license','other')
 or length(trim(coalesce(p_national_id,''))) not between 3 and 80
 or length(trim(coalesce(p_full_name,''))) not between 2 and 160
 or length(coalesce(p_additional_info,''))>1000 then raise exception 'INVALID_IDENTITY_DATA'; end if;
 if p_front_path !~ ('^'||uid::text||'/[0-9a-f-]{36}/front[.](jpg|png|webp)$')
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
