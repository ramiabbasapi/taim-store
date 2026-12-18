-- Regression contract for prices smaller than one ten-thousandth of a dollar.
DO $$
DECLARE
  v_count integer;
  v_function text;
BEGIN
  SELECT count(*) INTO v_count
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND (
      (table_name = 'products' AND column_name IN ('unit_price', 'cost_price'))
      OR (table_name = 'provider_products' AND column_name IN ('provider_price', 'cost_price'))
      OR (table_name = 'product_variants' AND column_name IN ('price', 'cost_price'))
      OR (table_name = 'product_packages' AND column_name = 'price')
      OR (table_name IN ('orders', 'order_items') AND column_name = 'unit_price')
    )
    AND data_type = 'numeric'
    AND numeric_scale = 12;

  IF v_count <> 9 THEN
    RAISE EXCEPTION 'Expected 9 high-precision unit price columns, found %', v_count;
  END IF;

  IF round(0.00000002::numeric(30,12) * 5000000000::bigint, 2) <> 100.00 THEN
    RAISE EXCEPTION 'Five billion micro-units should total exactly 100 USD';
  END IF;

  SELECT pg_get_functiondef('public.create_checkout_intent(bigint,bigint,bigint,text,bigint,text,text,jsonb)'::regprocedure)
    INTO v_function;
  IF v_function NOT LIKE '%v_unit numeric(30,12)%'
     OR v_function NOT LIKE '%round(v_unit*v_rate,12)%' THEN
    RAISE EXCEPTION 'Checkout function does not preserve micro-unit price precision';
  END IF;
END $$;
