-- TAIM STORE · Dynamic checkout recipient snapshot
-- Additive staging migration: adds place_order_v4 with server snapshots for dynamic fields.
-- It does not replace place_order_v3 and does not alter existing order history.
begin;

create or replace function public.place_order_v4(
  p_product int,
  p_variant bigint,
  p_target text,
  p_qty int,
  p_idem text,
  p_currency text default 'USD',
  p_recipient jsonb default '{}'::jsonb
) returns bigint
language plpgsql security definer set search_path=public as $$
declare
  uid uuid:=auth.uid();
  pf public.profiles;
  pr public.products;
  v public.product_variants;
  oid bigint;
  q int;
  unit_base numeric(18,6);
  base_total numeric(18,6);
  discount_pct numeric(5,2):=0;
  discount_total numeric(18,6):=0;
  final_usd numeric(18,6);
  exchange numeric(18,6):=1;
  final_local numeric(18,6);
  current_vip smallint:=1;
  current_wholesale boolean:=false;
  order_status text;
  idem_ledger text;
  recipient jsonb:=coalesce(p_recipient,'{}'::jsonb);
  key text;
  value text;
  cfg jsonb;
  cfg_key text;
  cfg_pattern text;
begin
  if uid is null then raise exception 'AUTH'; end if;
  if p_idem is null or char_length(p_idem) not between 8 and 100 then raise exception 'BAD_IDEM'; end if;
  if p_currency not in ('USD','SYP') then raise exception 'UNSUPPORTED_CURRENCY'; end if;
  if jsonb_typeof(recipient) <> 'object' then raise exception 'BAD_RECIPIENT'; end if;

  select * into pf from public.profiles where id=uid for update;
  if not found then raise exception 'AUTH'; end if;
  if pf.banned or coalesce(pf.frozen,false) then raise exception 'BANNED'; end if;
  if coalesce((select value from public.settings where key='maintenance'),'0')='1' and not pf.is_admin then
    raise exception 'MAINT';
  end if;

  select id into oid from public.orders where user_id=uid and idempotency_key=p_idem;
  if found then return oid; end if;

  select * into pr from public.products
   where id=p_product and active and not coalesce(is_archived,false);
  if not found then raise exception 'NO_PRODUCT'; end if;
  if p_target is null or char_length(p_target)<1 or char_length(p_target)>64 then raise exception 'BAD_TARGET'; end if;
  if char_length(coalesce(pr.target_regex,''))>0 and p_target !~ pr.target_regex then
    raise exception 'BAD_TARGET';
  end if;

  for key in select jsonb_object_keys(recipient) loop
    value:=recipient->>key;
    if char_length(key)>64 or char_length(value)>64 then raise exception 'BAD_RECIPIENT'; end if;
  end loop;

  for cfg in select jsonb_array_elements(coalesce(pr.required_fields,'[]'::jsonb)) loop
    cfg_key:=cfg->>'key';
    if cfg_key is null or char_length(cfg_key)>64 then raise exception 'BAD_FIELD_CONFIG'; end if;
    value:=recipient->>cfg_key;
    if value is null or char_length(trim(value))=0 then raise exception 'MISSING_REQUIRED_FIELD'; end if;
    cfg_pattern:=cfg->>'pattern';
    if cfg_pattern is not null and char_length(cfg_pattern)<=250 and value !~ cfg_pattern then
      raise exception 'BAD_FIELD_VALUE';
    end if;
  end loop;

  if p_variant is not null then
    select * into v from public.product_variants
     where id=p_variant and product_id=pr.id and active;
    if not found then raise exception 'NO_VARIANT'; end if;
    q:=coalesce(p_qty,1);
    if q<1 or q>100 then raise exception 'BAD_QTY'; end if;
    unit_base:=v.price;
  else
    q:=p_qty;
    if q is null or q<pr.min_qty or q>pr.max_qty then raise exception 'BAD_QTY'; end if;
    unit_base:=pr.unit_price;
  end if;

  select coalesce(p.vip_level,1),coalesce(p.is_wholesale,false)
    into current_vip,current_wholesale
    from public.profiles p where p.id=uid;
  current_vip:=greatest(1,least(6,coalesce(current_vip,1)));
  if current_vip=6 and not current_wholesale then current_vip:=5; end if;
  select coalesce(vl.discount_percent,0) into discount_pct
    from public.vip_levels vl
   where vl.level=current_vip and vl.enabled
     and (not vl.wholesale_only or current_wholesale);
  discount_pct:=coalesce(discount_pct,0);
  if exists(select 1 from public.vip_product_exclusions x
             where x.level=current_vip and x.product_id=pr.id) then discount_pct:=0; end if;

  base_total:=round(unit_base*q,6);
  discount_total:=round(base_total*discount_pct/100,6);
  final_usd:=round(base_total-discount_total,3);
  if not exists(select 1 from public.supported_currencies c where c.code=p_currency and c.enabled) then
    raise exception 'CURRENCY_DISABLED';
  end if;
  if p_currency='SYP' then
    select er.rate into exchange from public.exchange_rates er
     where er.base_currency='USD' and er.quote_currency='SYP'
     order by er.effective_at desc,er.id desc limit 1;
    if exchange is null or exchange<=0 then raise exception 'EXCHANGE_RATE_MISSING'; end if;
  end if;
  final_local:=case when p_currency='SYP' then round(final_usd*exchange,0) else final_usd end;
  if pf.balance<final_usd then raise exception 'LOW_BALANCE'; end if;
  if (select count(*) from public.orders where user_id=uid and created_at>now()-interval '1 minute')>=10 then
    raise exception 'RATE';
  end if;

  update public.profiles set balance=balance-final_usd where id=uid;
  order_status:=case when pr.fulfillment='api'
    and exists(select 1 from public.providers where id=pr.provider_id and active)
    then 'queued' else 'processing' end;

  insert into public.orders(
    user_id,product_id,product_name,target,recipient,qty,price,cost,profit,status,
    idempotency_key,delivery_type,variant_id,provider_id,
    currency_code,exchange_rate_snapshot,vip_level_snapshot,vip_discount_amount,
    vip_discount_percent,base_amount_usd,final_amount_usd,currency_amount
  ) values (
    uid,pr.id,pr.name||case when p_variant is not null then ' · '||v.name_ar else '' end,
    p_target,recipient,q,round(final_usd,3),
    round(q*case when p_variant is not null then coalesce(v.cost_price,0) else coalesce(pr.cost_price,0) end,3),
    round(final_usd-(q*case when p_variant is not null then coalesce(v.cost_price,0) else coalesce(pr.cost_price,0) end),3),
    order_status,p_idem,coalesce(pr.delivery_type,pr.fulfillment),p_variant,pr.provider_id,
    p_currency,exchange,current_vip,round(discount_total,6),discount_pct,
    base_total,final_usd,final_local
  ) returning id into oid;

  insert into public.order_items(
    order_id,product_id,variant_id,product_name,qty,unit_price,total,
    currency_code,exchange_rate_snapshot,vip_discount_percent
  ) values (
    oid,pr.id,p_variant,pr.name||case when p_variant is not null then ' · '||v.name_ar else '' end,
    q,round(final_usd/nullif(q,0),6),round(final_usd,3),p_currency,exchange,discount_pct
  );

  idem_ledger:='order:'||oid;
  insert into public.ledger(user_id,kind,amount,balance_after,reference_type,reference_id,note,idempotency_key)
  values(uid,'order',-round(final_usd,3),round(pf.balance-final_usd,3),'order',oid::text,
         'طلب #'||oid||' · '||pr.name,idem_ledger);
  return oid;
end $$;

revoke all on function public.place_order_v4(int,bigint,text,int,text,text,jsonb) from public,anon;
grant execute on function public.place_order_v4(int,bigint,text,int,text,text,jsonb) to authenticated;

commit;
