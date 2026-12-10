-- The pricing action is specifically the USD -> SYP rate used by the storefront.
-- Correct the legacy EUR label written by the previous RPC implementation.
update public.exchange_rates
set quote_currency = 'SYP'
where base_currency = 'USD'
  and quote_currency = 'EUR'
  and rate = 15200
  and coalesce(note, '') = '';

create or replace function public.admin_set_exchange_rate(p_rate numeric,p_note text default null)
returns void language plpgsql security definer
set search_path=pg_catalog,public,private
as $$
begin
 if not private.is_admin() then raise exception 'admin permission required'; end if;
 if p_rate is null or p_rate<=0 or p_rate>1000000000 then raise exception 'rate must be positive and within supported range'; end if;
 insert into public.exchange_rates(base_currency,quote_currency,rate,changed_by,note)
 values('USD','SYP',p_rate,auth.uid(),coalesce(p_note,''));
end $$;
revoke all on function public.admin_set_exchange_rate(numeric,text) from public,anon;
grant execute on function public.admin_set_exchange_rate(numeric,text) to authenticated,service_role;
