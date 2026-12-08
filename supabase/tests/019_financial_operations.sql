-- Run only against a disposable/staging Supabase database after migration 019.
do $$
declare
  fn text;
  normalized text;
begin
  select pg_get_functiondef('public.refund_order(bigint,text)'::regprocedure) into fn;
  normalized := regexp_replace(lower(fn), '\s+', '', 'g');
  if position('o.statusin(''refunded'',''cancelled'')' in normalized)=0
     or position('l.kind=''refund''' in normalized)=0
     or position('refund:' in fn)=0
     or position('balance_after' in fn)=0 then
    raise exception 'FAIL: rejected provider orders need a safe exactly-once refund path';
  end if;

  select pg_get_functiondef('public.fail_provider_job(bigint,uuid,text,boolean,boolean,integer)'::regprocedure) into fn;
  if position('next_state := ''failed''' in fn)=0
     or position('status=''manual_review''' in fn)=0 then
    raise exception 'FAIL: definitive failures must be refundable while ambiguous outcomes stay in review';
  end if;

  select pg_get_functiondef('public.submit_topup_v2(integer,text,numeric,text,text,text)'::regprocedure) into fn;
  if position('m.fee_percent' in fn)=0 then
    raise exception 'FAIL: manual deposit credit does not apply the configured fee';
  end if;
  select pg_get_functiondef('public.submit_automatic_topup(uuid,integer,numeric,text,text,text)'::regprocedure) into fn;
  if position('m.fee_percent' in fn)=0 then
    raise exception 'FAIL: automatic deposit credit does not apply the configured fee';
  end if;

  select pg_get_functiondef('public.admin_complete_manual_order(bigint,text)'::regprocedure) into fn;
  if position('orders.manage' in fn)=0 or position('NOT_MANUAL_ORDER' in fn)=0
     or position('REVIEW_NOTE_REQUIRED' in fn)=0 then
    raise exception 'FAIL: manual completion must be permission-gated, auditable, and exclude API orders';
  end if;

  select pg_get_functiondef('public.admin_requeue_provider_job(bigint,text)'::regprocedure) into fn;
  if position('providers.manage' in fn)=0 or position('manual_review' in fn)=0
     or position('REVIEW_NOTE_REQUIRED' in fn)=0 or position('for update' in lower(fn))=0 then
    raise exception 'FAIL: provider queue recovery must be permission-gated and audited after verification';
  end if;
  select pg_get_functiondef('public.admin_list_provider_jobs(text,integer)'::regprocedure) into fn;
  if position('providers.manage' in fn)=0 or position('least' in lower(fn))=0 then
    raise exception 'FAIL: provider queue monitoring must be permission-gated and bounded';
  end if;

  select pg_get_functiondef('public.admin_review_withdrawal(bigint,text,text)'::regprocedure) into fn;
  if position('TRANSFER_REFERENCE_REQUIRED' in fn)=0 then
    raise exception 'FAIL: withdrawal payout cannot be marked paid without a recorded transfer reference';
  end if;

  if has_function_privilege('anon','public.admin_complete_manual_order(bigint,text)','EXECUTE')
     or has_function_privilege('anon','public.submit_automatic_topup(uuid,integer,numeric,text,text,text)','EXECUTE')
     or has_function_privilege('anon','public.fail_provider_job(bigint,uuid,text,boolean,boolean,integer)','EXECUTE')
     or has_function_privilege('anon','public.admin_list_provider_jobs(text,integer)','EXECUTE')
     or has_function_privilege('anon','public.admin_requeue_provider_job(bigint,text)','EXECUTE') then
    raise exception 'FAIL: anonymous role can execute a protected operational RPC';
  end if;
  raise notice 'PASS: financial operation definitions preserve review, fee, permission, and exactly-once safeguards';
end $$;
