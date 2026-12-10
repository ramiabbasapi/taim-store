create or replace function public.admin_adjust_balance(
  p_user uuid,
  p_amount numeric,
  p_note text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_profile public.profiles%rowtype;
  v_new numeric(18,2);
  v_kind text;
  v_note text := left(coalesce(nullif(trim(p_note), ''), 'رصيد مُهدى من إدارة TAIM STORE'), 500);
  v_amount numeric(18,2);
begin
  if auth.uid() is null or not private.has_permission('users.manage') then
    raise exception 'FORBIDDEN';
  end if;
  if p_user is null or p_amount is null or p_amount = 0
     or abs(p_amount) > 1000000
     or p_idempotency_key is null
     or length(trim(p_idempotency_key)) < 12 then
    raise exception 'INVALID_ADJUSTMENT';
  end if;

  v_amount := round(p_amount, 2);
  if v_amount = 0 then raise exception 'INVALID_ADJUSTMENT'; end if;

  select * into v_profile
  from public.profiles
  where id = p_user
  for update;

  if not found then raise exception 'USER_NOT_FOUND'; end if;

  if exists (
    select 1 from public.ledger
    where user_id = p_user and idempotency_key = p_idempotency_key
  ) then
    return jsonb_build_object('status', 'already_applied', 'balance', v_profile.balance);
  end if;

  v_new := v_profile.balance + v_amount;
  if v_new < 0 then raise exception 'INSUFFICIENT_BALANCE'; end if;

  v_kind := case when v_amount > 0 then 'admin_credit' else 'admin_debit' end;

  update public.profiles
  set balance = v_new, updated_at = now()
  where id = p_user;

  insert into public.ledger(
    user_id, kind, amount, currency_code, balance_after, note,
    reference_type, reference_id, idempotency_key
  ) values (
    p_user, v_kind, v_amount, 'USD', v_new, v_note,
    'admin_adjustment', p_idempotency_key, p_idempotency_key
  );

  insert into public.admin_log(admin_id, action, details)
  values (
    auth.uid(),
    case when v_amount > 0 then 'balance_gift' else 'balance_adjustment' end,
    jsonb_build_object(
      'user_id', p_user,
      'amount_usd', v_amount,
      'note', v_note,
      'idempotency_key', p_idempotency_key
    )
  );

  if v_amount > 0 then
    insert into public.notifications(
      user_id, kind, title_ar, title_en, body_ar, body_en, link
    ) values (
      p_user,
      'wallet',
      'وصلتك هدية رصيد 🎁',
      'You received a balance gift 🎁',
      'أضافت إدارة TAIM STORE إلى محفظتك رصيداً بقيمة $' ||
        to_char(v_amount, 'FM999999999990.00') ||
        case when v_note <> 'رصيد مُهدى من إدارة TAIM STORE' then E'\n' || v_note else '' end,
      'TAIM STORE added $' || to_char(v_amount, 'FM999999999990.00') ||
        ' to your wallet.',
      '/account/wallet'
    );
  end if;

  return jsonb_build_object('status', 'applied', 'balance', v_new);
end
$function$;

revoke all on function public.admin_adjust_balance(uuid, numeric, text, text) from public, anon;
grant execute on function public.admin_adjust_balance(uuid, numeric, text, text) to authenticated, service_role;
