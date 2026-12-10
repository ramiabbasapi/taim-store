-- TAIM STORE checkout atomicity/idempotency test. All test rows and balance changes are rolled back.
BEGIN;
DO $$
DECLARE
  v_user uuid;
  v_category bigint;
  v_instant_product bigint;
  v_dynamic_product bigint;
  v_order bigint;
  v_order_again bigint;
  v_dynamic_order bigint;
  v_idem text:=gen_random_uuid()::text;
  v_dynamic_idem text:=gen_random_uuid()::text;
  v_balance numeric;
BEGIN
  SELECT id INTO v_user FROM auth.users ORDER BY created_at LIMIT 1;
  IF v_user IS NULL THEN RAISE EXCEPTION 'No Auth user available for transactional checkout test'; END IF;
  PERFORM set_config('request.jwt.claim.sub',v_user::text,true);
  PERFORM set_config('request.jwt.claim.role','authenticated',true);

  INSERT INTO public.categories(title,title_en,name,active)
  VALUES('SCHEMA TEST','SCHEMA TEST','SCHEMA TEST',true)
  RETURNING id INTO v_category;

  INSERT INTO public.products(category_id,name,unit_price,cost_price,purchase_model,required_fields,
    target_regex,fulfillment,delivery_type,active,is_archived,min_qty,max_qty)
  VALUES(v_category,'__SCHEMA_TEST_INSTANT__',10,2,'instant_purchase','[]'::jsonb,
    '^[0-9]{6,12}$','manual','manual',true,false,1,100)
  RETURNING id INTO v_instant_product;

  INSERT INTO public.products(category_id,name,unit_price,cost_price,purchase_model,required_fields,
    target_regex,fulfillment,delivery_type,active,is_archived,min_qty,max_qty)
  VALUES(v_category,'__SCHEMA_TEST_DYNAMIC__',5,1,'manual_quantity_with_id',
    '[{"key":"player_id","type":"string","required":true,"pattern":"^[0-9]{6,12}$"}]'::jsonb,
    '^[0-9]{6,12}$','manual','manual',true,false,1,100)
  RETURNING id INTO v_dynamic_product;

  UPDATE public.profiles SET balance=100 WHERE id=v_user;

  v_order:=public.place_order_v4(v_instant_product::int,NULL,'digital_code',2,v_idem,'USD','{}'::jsonb);
  v_order_again:=public.place_order_v4(v_instant_product::int,NULL,'digital_code',2,v_idem,'USD','{}'::jsonb);
  IF v_order<>v_order_again THEN RAISE EXCEPTION 'Idempotent checkout returned different order IDs'; END IF;

  v_dynamic_order:=public.place_order_v4(v_dynamic_product::int,NULL,'12345678',1,v_dynamic_idem,'USD',
    '{"player_id":"12345678"}'::jsonb);

  SELECT balance INTO v_balance FROM public.profiles WHERE id=v_user;
  IF v_balance<>75 THEN RAISE EXCEPTION 'Expected 25 USD total debit exactly once per order; got balance %',v_balance; END IF;
  IF (SELECT count(*) FROM public.ledger WHERE reference_type='order' AND reference_id IN (v_order::text,v_dynamic_order::text))<>2 THEN
    RAISE EXCEPTION 'Expected exactly two checkout ledger entries'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE id=v_order AND status='processing' AND target='digital_code') THEN
    RAISE EXCEPTION 'Instant purchase was not confirmed with the expected target'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE id=v_dynamic_order AND recipient->>'player_id'='12345678') THEN
    RAISE EXCEPTION 'Dynamic recipient fields were not persisted'; END IF;
END
$$;
ROLLBACK;
