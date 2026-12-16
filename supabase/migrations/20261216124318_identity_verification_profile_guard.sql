begin;
create or replace function public.prevent_self_identity_verification_change()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $$
begin
 if auth.uid() is not null and auth.uid()=old.id and (new.identity_verified is distinct from old.identity_verified or new.identity_verified_at is distinct from old.identity_verified_at) then
  raise exception 'IDENTITY_VERIFICATION_ADMIN_ONLY';
 end if;
 return new;
end $$;
drop trigger if exists profiles_identity_verification_admin_only on public.profiles;
create trigger profiles_identity_verification_admin_only before update on public.profiles for each row execute function public.prevent_self_identity_verification_change();
commit;
