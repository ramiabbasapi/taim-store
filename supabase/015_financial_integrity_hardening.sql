-- TAIM STORE · Phase 18: financial integrity hardening
-- Additive function replacements only. No table rebuilds, data deletion, or balance backfills.
begin;

-- A rejected withdrawal is reversed exactly once and records the resulting wallet balance.
create or replace function public.admin_review_withdrawal(
  p_id bigint, p_status text, p_note text default null
) returns void
language plpgsql security definer set search_path=public as $$
declare
  w public.withdrawals;
  new_balance numeric(14,3);
  reversal_key text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('payments.review') then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('paid','rejected') then raise exception 'BAD_STATUS'; end if;

  select * into w from public.withdrawals where id=p_id and status='pending' for update;
  if not found then raise exception 'NOT_PENDING'; end if;

  if p_status='rejected' then
    reversal_key := 'withdrawal-reversal:' || w.id::text;
    if exists(select 1 from public.ledger where idempotency_key=reversal_key) then
      raise exception 'REVERSAL_LEDGER_EXISTS';
    end if;
    update public.profiles set balance=balance+w.amount
      where id=w.user_id returning balance into new_balance;
    if not found then raise exception 'USER_NOT_FOUND'; end if;
    insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
      values(w.user_id,'refund',w.amount,new_balance,'withdrawal',w.id::text,
        'إرجاع سحب مرفوض #'||w.id,reversal_key);
  end if;

  update public.withdrawals set status=p_status,note=left(coalesce(p_note,''),500),
    reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
  insert into public.admin_log(admin_id,action,details)
    values(auth.uid(),'review_withdrawal',jsonb_build_object('id',p_id,'status',p_status));
end $$;
revoke all on function public.admin_review_withdrawal(bigint,text,text) from public,anon;
grant execute on function public.admin_review_withdrawal(bigint,text,text) to authenticated;

-- Refunds fail closed if a refund ledger entry already exists; the row lock serializes reviewers.
create or replace function public.refund_order(p_order bigint,p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare
  o public.orders;
  new_balance numeric(14,3);
  refund_key text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('orders.refund') then raise exception 'FORBIDDEN'; end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'NO_ORDER'; end if;
  if o.status in ('refunded','rejected','cancelled') then raise exception 'ALREADY_REFUNDED'; end if;
  if o.status in ('completed','done') then raise exception 'ALREADY_COMPLETED'; end if;
  if o.price is null or o.price<=0 then raise exception 'INVALID_REFUND_AMOUNT'; end if;

  refund_key := 'refund:'||o.id::text;
  if exists(select 1 from public.ledger where idempotency_key=refund_key) then
    raise exception 'REFUND_LEDGER_EXISTS';
  end if;
  update public.profiles set balance=balance+o.price
    where id=o.user_id returning balance into new_balance;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
    values(o.user_id,'refund',o.price,new_balance,'order',o.id::text,
      coalesce(p_note,'استرجاع طلب #'||o.id),refund_key);
  update public.orders set status='refunded',note=coalesce(p_note,note),updated_at=now() where id=o.id;
  perform public.log_admin('refund_order',jsonb_build_object('id',o.id,'amount',o.price));
end $$;
revoke all on function public.refund_order(bigint,text) from public,anon;
grant execute on function public.refund_order(bigint,text) to authenticated;

-- Keep the customer withdrawal request atomic and validate its free-form payment details server-side.
create or replace function public.request_withdrawal(p_amount numeric,p_method text,p_account text)
returns bigint language plpgsql security definer set search_path=public as $$
declare
  uid uuid:=auth.uid();
  pf public.profiles;
  wid bigint;
  new_balance numeric(14,3);
  method_value text:=left(trim(coalesce(p_method,'')),80);
  account_value text:=trim(coalesce(p_account,''));
begin
  if uid is null then raise exception 'AUTH'; end if;
  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if p_amount is null or p_amount<=0 or p_amount>1000000000 then raise exception 'BAD_AMOUNT'; end if;
  if char_length(method_value)<2 or char_length(account_value) not between 3 and 300 then raise exception 'BAD_PAYOUT_DETAILS'; end if;
  if pf.balance<p_amount then raise exception 'LOW_BALANCE'; end if;
  if (select count(*) from public.withdrawals where user_id=uid and status='pending')>=3 then
    raise exception 'TOO_MANY_PENDING';
  end if;

  update public.profiles set balance=balance-round(p_amount,3)
    where id=uid returning balance into new_balance;
  insert into public.withdrawals(user_id,amount,method,account_info)
    values(uid,round(p_amount,3),method_value,account_value) returning id into wid;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
    values(uid,'withdrawal',-round(p_amount,3),new_balance,'withdrawal',wid::text,
      'طلب سحب #'||wid,'withdrawal:'||wid::text);
  return wid;
end $$;
revoke all on function public.request_withdrawal(numeric,text,text) from public,anon;
grant execute on function public.request_withdrawal(numeric,text,text) to authenticated;

-- Top-up approval must never silently ignore a duplicate ledger key after changing the balance.
create or replace function public.admin_review_topup_v2(
  p_id bigint,p_approve boolean,p_note text default null
) returns void language plpgsql security definer set search_path=public as $$
declare
  t public.topups;
  new_balance numeric(14,3);
  topup_key text;
begin
  if auth.uid() is null then raise exception 'AUTH'; end if;
  if not public.has_permission('payments.review') then raise exception 'FORBIDDEN'; end if;
  select * into t from public.topups where id=p_id and status='pending' for update;
  if not found then raise exception 'NOT_PENDING'; end if;
  if t.credit is null or t.credit<=0 then raise exception 'INVALID_CREDIT'; end if;

  if p_approve then
    topup_key := 'topup:'||t.id::text;
    if exists(select 1 from public.ledger where idempotency_key=topup_key) then
      raise exception 'TOPUP_LEDGER_EXISTS';
    end if;
    update public.profiles set balance=balance+t.credit
      where id=t.user_id returning balance into new_balance;
    if not found then raise exception 'USER_NOT_FOUND'; end if;
    update public.topups set status='approved',note=left(coalesce(p_note,''),500),
      reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
    insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
      values(t.user_id,'topup',t.credit,new_balance,'topup',t.id::text,
        'إيداع #'||t.id||' عبر '||t.method_name,topup_key);
    insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
      values(t.user_id,'success','تم قبول الإيداع','Deposit approved',
        'تمت إضافة '||t.credit||' USD إلى محفظتك.','Your wallet was credited with '||t.credit||' USD.','/account/wallet');
  else
    update public.topups set status='rejected',note=left(coalesce(p_note,''),500),
      reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
    insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
      values(t.user_id,'failure','تم رفض الإيداع','Deposit rejected',
        'تم رفض طلب الإيداع #'||t.id||'. راجع الملاحظة أو تواصل مع الدعم.','Deposit #'||t.id||' was rejected. Check the note or contact support.','/account/wallet');
  end if;

  insert into public.admin_log(admin_id,action,details)
    values(auth.uid(),'review_topup_v2',jsonb_build_object('id',p_id,'approved',p_approve,'credit_usd',t.credit));
end $$;
revoke all on function public.admin_review_topup_v2(bigint,boolean,text) from public,anon;
grant execute on function public.admin_review_topup_v2(bigint,boolean,text) to authenticated;

commit;
