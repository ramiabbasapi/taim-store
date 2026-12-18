-- Regression contract for quantities larger than PostgreSQL int4.
DO $$
DECLARE
  v_count integer;
  v_big_value bigint := 5000000000;
BEGIN
  IF v_big_value <> 5000000000::bigint THEN
    RAISE EXCEPTION 'bigint quantity literal was not preserved';
  END IF;

  SELECT count(*) INTO v_count
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND (
      (table_name = 'products' AND column_name IN ('min_qty', 'max_qty'))
      OR (table_name = 'provider_products' AND column_name IN ('min_qty', 'max_qty'))
      OR (table_name IN ('orders', 'order_items') AND column_name = 'qty')
      OR (table_name IN ('product_packages', 'product_variants') AND column_name = 'quantity')
    )
    AND data_type = 'bigint';

  IF v_count <> 8 THEN
    RAISE EXCEPTION 'Expected 8 bigint quantity columns, found %', v_count;
  END IF;

  IF to_regprocedure('public.create_checkout_intent(bigint,bigint,bigint,text,bigint,text,text,jsonb)') IS NULL
     OR to_regprocedure('public.place_order_v3(integer,bigint,text,bigint,text,text)') IS NULL
     OR to_regprocedure('public.place_order_v4(integer,bigint,text,bigint,text,text,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Large-quantity checkout RPC signatures are missing';
  END IF;
END $$;
