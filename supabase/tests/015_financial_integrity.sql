-- Run manually on STAGING after migration 015. Read-only catalog assertions; no customer data is changed.
do $$
declare
  fn text;
begin
  select pg_get_functiondef('public.admin_review_withdrawal(bigint,text,text)'::regprocedure) into fn;
  if position('withdrawal-reversal:' in fn)=0 or position('balance_after' in fn)=0 then
    raise exception 'FAIL: withdrawal rejection lacks idempotent reversal ledger/balance snapshot';
  end if;

  select pg_get_functiondef('public.refund_order(bigint,text)'::regprocedure) into fn;
  if position('refund:' in fn)=0 or position('REFUND_LEDGER_EXISTS' in fn)=0 or position('balance_after' in fn)=0 then
    raise exception 'FAIL: order refund lacks duplicate-ledger guard/balance snapshot';
  end if;

  select pg_get_functiondef('public.admin_review_topup_v2(bigint,boolean,text)'::regprocedure) into fn;
  if position('TOPUP_LEDGER_EXISTS' in fn)=0 or position('balance_after' in fn)=0 then
    raise exception 'FAIL: top-up approval lacks duplicate-ledger guard/balance snapshot';
  end if;

  select pg_get_functiondef('public.request_withdrawal(numeric,text,text)'::regprocedure) into fn;
  if position('BAD_PAYOUT_DETAILS' in fn)=0 or position('balance_after' in fn)=0 then
    raise exception 'FAIL: withdrawal request lacks payout-detail validation/balance snapshot';
  end if;

  if has_function_privilege('anon','public.request_withdrawal(numeric,text,text)','EXECUTE')
     or has_function_privilege('anon','public.admin_review_withdrawal(bigint,text,text)','EXECUTE')
     or has_function_privilege('anon','public.refund_order(bigint,text)','EXECUTE')
     or has_function_privilege('anon','public.admin_review_topup_v2(bigint,boolean,text)','EXECUTE') then
    raise exception 'FAIL: anonymous role can execute a protected financial RPC';
  end if;
  raise notice 'PASS: financial RPC definitions contain duplicate-ledger guards, balance snapshots, and anon execution is revoked';
end $$;
