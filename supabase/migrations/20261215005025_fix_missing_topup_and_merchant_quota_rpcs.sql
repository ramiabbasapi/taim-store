-- Restore the two RPCs called by the existing application.
-- Scope: manual top-up submission and merchant API per-key quota only.
-- No tables, columns, policies, balances, or existing RPCs are modified.

create or replace function public.submit_topup_v2(
  p_method integer,
  p_txn text,
  p_amount numeric,
  p_currency text,
  p_image text,
  p_idem text
) returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_method public.topup_methods%rowtype;
  v_currency text := upper(trim(coalesce(p_currency,'')));
  v_txn text := upper(trim(coalesce(p_txn,'')));
  v_rate numeric(24,10) := 1;
  v_id bigint;
  v_existing public.topups%rowtype;
  v_pending integer;
begin
  if v_uid is null then raise exception using message = 'AUTHENTICATION_REQUIRED'; end if;
  if p_idem is null or p_idem !~ '^[a-fA-F0-9]{64}$' then
    raise exception using message = 'BAD_IDEMPOTENCY_KEY';
  end if;
  if p_method is null or p_method < 1 or p_amount is null or p_amount <= 0
     or v_txn !~ '^[A-Z0-9-]{6,64}$' then
    raise exception using message = 'BAD_AMOUNT_OR_TRANSACTION';
  end if;
  if p_image is null or length(p_image) > 500
     or p_image !~ ('^' || v_uid::text || '/[A-Za-z0-9_-]+[.](jpg|png|webp|pdf)$') then
    raise exception using message = 'PROOF_REQUIRED';
  end if;

  select * into v_profile from public.profiles where id = v_uid for update;
  if not found or v_profile.banned or v_profile.frozen then
    raise exception using message = 'ACCOUNT_UNAVAILABLE';
  end if;

  select * into v_existing from public.topups
  where user_id = v_uid and idempotency_key = p_idem;
  if found then
    if v_existing.method_id = p_method and upper(v_existing.txn) = v_txn
       and v_existing.amount = p_amount and upper(v_existing.currency_code) = v_currency then
      return v_existing.id;
    end if;
    raise exception using message = 'DUP_TXN_OR_IDEMPOTENCY';
  end if;

  select * into v_method from public.topup_methods
  where id = p_method and active for share;
  if not found then raise exception using message = 'PAYMENT_METHOD_UNAVAILABLE'; end if;
  if coalesce(v_method.payment_mode, 'manual') <> 'manual' then
    raise exception using message = 'AUTOMATIC_PROVIDER_NOT_CONFIGURED';
  end if;
  if v_currency = '' or v_currency <> upper(trim(v_method.currency))
     or not exists (select 1 from public.supported_currencies c where c.code = v_currency and c.enabled) then
    raise exception using message = 'CURRENCY_MISMATCH';
  end if;
  if p_amount < v_method.min_amount or (v_method.max_amount is not null and p_amount > v_method.max_amount) then
    raise exception using message = 'BAD_AMOUNT';
  end if;

  if v_currency <> 'USD' then
    select er.rate into v_rate from public.exchange_rates er
    where er.base_currency = 'USD' and er.quote_currency = v_currency
      and er.effective_at <= now() and er.rate > 0
    order by er.effective_at desc, er.id desc limit 1;
    if v_rate is null then raise exception using message = 'EXCHANGE_RATE_MISSING'; end if;
  end if;

  select count(*) into v_pending from public.topups
  where user_id = v_uid and status = 'pending';
  if v_pending >= 5 then raise exception using message = 'TOO_MANY_PENDING'; end if;

  insert into public.topups (
    user_id, method_id, method_name, txn, amount, credit, currency_code,
    exchange_rate_snapshot, image_path, proof_url, status, idempotency_key
  ) values (
    v_uid, v_method.id, v_method.name, v_txn, p_amount, p_amount, v_currency,
    v_rate, p_image, p_image, 'pending', p_idem
  )
  on conflict (user_id, idempotency_key) do nothing
  returning id into v_id;

  if v_id is not null then return v_id; end if;

  select * into v_existing from public.topups
  where user_id = v_uid and idempotency_key = p_idem;
  if found and v_existing.method_id = p_method and upper(v_existing.txn) = v_txn
     and v_existing.amount = p_amount and upper(v_existing.currency_code) = v_currency then
    return v_existing.id;
  end if;
  raise exception using message = 'DUP_TXN_OR_IDEMPOTENCY';

exception
  when unique_violation then
    select * into v_existing from public.topups
    where user_id = v_uid and idempotency_key = p_idem;
    if found and v_existing.method_id = p_method and upper(v_existing.txn) = v_txn
       and v_existing.amount = p_amount and upper(v_existing.currency_code) = v_currency then
      return v_existing.id;
    end if;
    raise exception using message = 'DUP_TXN_OR_IDEMPOTENCY';
end;
$function$;

revoke all on function public.submit_topup_v2(integer,text,numeric,text,text,text) from public, anon, service_role;
grant execute on function public.submit_topup_v2(integer,text,numeric,text,text,text) to authenticated;

create or replace function public.consume_merchant_api_quota(
  p_key uuid,
  p_limit integer
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_key uuid;
  v_window timestamptz := date_trunc('minute', statement_timestamp());
  v_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using message = 'FORBIDDEN';
  end if;
  if p_key is null or p_limit is null or p_limit < 1 or p_limit > 10000 then
    raise exception using message = 'BAD_REQUEST';
  end if;

  select k.id into v_key from public.merchant_api_keys k
  where k.id = p_key and k.active
    and (k.expires_at is null or k.expires_at > statement_timestamp())
  for update;
  if v_key is null then return false; end if;

  insert into public.merchant_api_rate_windows as mw (key_id, window_start, request_count)
  values (v_key, v_window, 1)
  on conflict (key_id, window_start)
  do update set request_count = mw.request_count + 1
  where mw.request_count < p_limit
  returning request_count into v_count;

  if v_count is null then return false; end if;

  update public.merchant_api_keys set last_used_at = statement_timestamp()
  where id = v_key;
  return true;
end;
$function$;

revoke all on function public.consume_merchant_api_quota(uuid,integer) from public, anon, authenticated;
grant execute on function public.consume_merchant_api_quota(uuid,integer) to service_role;
