-- TAIM STORE · Phase 7: auditable manual deposits and wallet ledger hardening
-- Additive migration. Does not remove or rewrite existing financial records.
begin;

alter table public.topups
  add column if not exists currency_code text not null default 'SYP' check (currency_code in ('USD','SYP')),
  add column if not exists exchange_rate_snapshot numeric(18,6) not null default 1 check (exchange_rate_snapshot > 0),
  add column if not exists idempotency_key text,
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz;

create unique index if not exists topups_user_idem_uq
  on public.topups(user_id,idempotency_key) where idempotency_key is not null;
create index if not exists topups_pending_created_idx
  on public.topups(created_at desc) where status='pending';

-- Payment reviewers may inspect all deposit requests; customers remain limited to their own.
drop policy if exists top_sel on public.topups;
create policy top_sel on public.topups for select to authenticated
  using (user_id=auth.uid() or public.is_admin() or public.has_permission('payments.review'));

-- Private proof storage. Files are stored under <auth.uid()>/<random-name>.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('deposit-proofs','deposit-proofs',false,5242880,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false,file_size_limit=5242880,
  allowed_mime_types=array['image/jpeg','image/png','image/webp','application/pdf'];

drop policy if exists deposit_proofs_insert_own on storage.objects;
create policy deposit_proofs_insert_own on storage.objects
 for insert to authenticated with check (
   bucket_id='deposit-proofs' and (storage.foldername(name))[1]=auth.uid()::text
 );
drop policy if exists deposit_proofs_read_own_or_review on storage.objects;
create policy deposit_proofs_read_own_or_review on storage.objects
 for select to authenticated using (
   bucket_id='deposit-proofs' and (
     (storage.foldername(name))[1]=auth.uid()::text
     or public.has_permission('payments.review')
   )
 );

-- Deposit amount is entered in the method's settlement currency.
-- Customer wallet is USD-denominated; SYP deposits are converted using a fixed snapshot.
create or replace function public.submit_topup_v2(
  p_method int, p_txn text, p_amount numeric, p_currency text,
  p_image text, p_idem text
) returns bigint
language plpgsql security definer set search_path=public as $$
declare
  uid uuid:=auth.uid(); pf public.profiles; m public.topup_methods;
  tid bigint; credit_usd numeric(14,3); rate numeric(18,6):=1;
begin
  if uid is null then raise exception 'AUTH'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_IDEM'; end if;
  if p_currency not in ('USD','SYP') then raise exception 'BAD_CURRENCY'; end if;

  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin then
    raise exception 'MAINT';
  end if;

  select id into tid from public.topups where user_id=uid and idempotency_key=p_idem;
  if found then return tid; end if;

  select * into m from public.topup_methods where id=p_method and active;
  if not found then raise exception 'NO_METHOD'; end if;
  if coalesce(m.payment_mode,'manual')<>'manual' then raise exception 'AUTOMATIC_PROVIDER_NOT_CONFIGURED'; end if;
  if m.currency<>p_currency then raise exception 'CURRENCY_MISMATCH'; end if;
  if p_txn is null or p_txn !~ '^[A-Za-z0-9-]{6,64}$' then raise exception 'BAD_TXN'; end if;
  if p_amount is null or p_amount<m.min_amount or (m.max_amount is not null and p_amount>m.max_amount) then
    raise exception 'BAD_AMOUNT';
  end if;
  if p_image is null or p_image !~ ('^'||uid::text||'/[A-Za-z0-9._-]{10,120}$') then raise exception 'PROOF_REQUIRED'; end if;
  if (select count(*) from public.topups where user_id=uid and status='pending')>=5 then raise exception 'TOO_MANY_PENDING'; end if;

  if p_currency='SYP' then
    select er.rate into rate from public.exchange_rates er
     where er.base_currency='USD' and er.quote_currency='SYP'
     order by er.effective_at desc,er.id desc limit 1;
    if rate is null or rate<=0 then raise exception 'EXCHANGE_RATE_MISSING'; end if;
    credit_usd:=round(p_amount/rate,3);
  else
    credit_usd:=round(p_amount,3);
  end if;
  if credit_usd<=0 then raise exception 'BAD_AMOUNT'; end if;

  begin
    insert into public.topups(user_id,method_id,method_name,txn,amount,credit,image_path,
      currency_code,exchange_rate_snapshot,idempotency_key,status)
    values(uid,m.id,m.name,p_txn,p_amount,credit_usd,p_image,p_currency,rate,p_idem,'pending')
    returning id into tid;
  exception when unique_violation then
    raise exception 'DUP_TXN_OR_IDEMPOTENCY';
  end;
  insert into public.notifications(user_id,kind,title_ar,title_en,body_ar,body_en,link)
  values(uid,'deposit','تم استلام طلب الإيداع','Deposit request received',
    'طلب الإيداع #'||tid||' قيد المراجعة.','Deposit #'||tid||' is awaiting review.','/account/wallet');
  return tid;
end $$;

create or replace function public.admin_review_topup_v2(
  p_id bigint, p_approve boolean, p_note text default null
) returns void
language plpgsql security definer set search_path=public as $$
declare t public.topups; pf public.profiles; new_balance numeric(14,3);
begin
  if not public.has_permission('payments.review') then raise exception 'FORBIDDEN'; end if;
  select * into t from public.topups where id=p_id and status='pending' for update;
  if not found then raise exception 'NOT_PENDING'; end if;
  if t.credit<=0 then raise exception 'INVALID_CREDIT'; end if;

  if p_approve then
    select * into pf from public.profiles where id=t.user_id for update;
    if not found then raise exception 'USER_NOT_FOUND'; end if;
    update public.profiles set balance=balance+t.credit where id=t.user_id returning balance into new_balance;
    update public.topups set status='approved',note=left(coalesce(p_note,''),500),
      reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
    insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
    values(t.user_id,'topup',t.credit,new_balance,'topup',t.id::text,
      'إيداع #'||t.id||' عبر '||t.method_name,'topup:'||t.id)
    on conflict (idempotency_key) do nothing;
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

revoke all on function public.submit_topup_v2(int,text,numeric,text,text,text) from public,anon;
grant execute on function public.submit_topup_v2(int,text,numeric,text,text,text) to authenticated;
revoke all on function public.admin_review_topup_v2(bigint,boolean,text) from public,anon;
grant execute on function public.admin_review_topup_v2(bigint,boolean,text) to authenticated;

commit;
