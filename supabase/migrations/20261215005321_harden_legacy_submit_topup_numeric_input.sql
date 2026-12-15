-- Reject PostgreSQL special numeric values on the legacy manual top-up RPC too.
-- This prevents numeric NaN from reaching topups and the admin crediting workflow.

create or replace function public.submit_topup(
  p_method integer,
  p_txn text,
  p_amount numeric,
  p_image text default null
) returns bigint
language plpgsql
security definer
set search_path = 'pg_catalog', 'public', 'private'
as $function$
declare
  v_uid uuid := auth.uid();
  v_method public.topup_methods%rowtype;
  v_id bigint;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity')
     or p_amount <= 0 or coalesce(trim(p_txn),'')='' then
    raise exception 'valid transaction reference and amount required';
  end if;
  select * into v_method from public.topup_methods where id=p_method and active;
  if not found then raise exception 'payment method unavailable'; end if;
  if p_amount<v_method.min_amount or (v_method.max_amount is not null and p_amount>v_method.max_amount) then
    raise exception 'amount outside method limits';
  end if;
  insert into public.topups(user_id,method_id,method_name,txn,amount,credit,currency_code,image_path,proof_url,status,idempotency_key)
  values(v_uid,p_method,v_method.name,trim(p_txn),p_amount,p_amount,v_method.currency_code,p_image,p_image,'pending','topup:'||v_uid::text||':'||trim(p_txn))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'this transaction reference has already been submitted';
end;
$function$;
