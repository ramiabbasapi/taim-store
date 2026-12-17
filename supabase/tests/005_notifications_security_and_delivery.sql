-- Read-only regression contract for notification ownership, permissions and event coverage.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='notifications'
      AND column_name='user_id' AND is_nullable='NO'
  ) THEN RAISE EXCEPTION 'notifications.user_id must be NOT NULL'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='notifications' AND c.relrowsecurity
  ) THEN RAISE EXCEPTION 'notifications RLS must remain enabled'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='notifications'
      AND policyname='notifications_owner_read'
      AND qual LIKE '%auth.uid%'
      AND qual NOT LIKE '%is_admin%'
  ) THEN RAISE EXCEPTION 'Notification read policy must be owner-only'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND indexname='notifications_event_key_uidx'
  ) THEN RAISE EXCEPTION 'Notification event idempotency index is missing'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='notification_broadcasts' AND c.relrowsecurity
  ) THEN RAISE EXCEPTION 'Notification broadcast history must have RLS enabled'; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.permissions WHERE code='notifications.manage') THEN
    RAISE EXCEPTION 'notifications.manage permission is missing';
  END IF;

  IF NOT has_function_privilege('authenticated','public.admin_send_notification(uuid[],boolean,text,text,text,text,text)','EXECUTE')
     OR has_function_privilege('anon','public.admin_send_notification(uuid[],boolean,text,text,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Admin broadcast RPC grants are incorrect';
  END IF;

  IF NOT has_function_privilege('authenticated','public.mark_all_notifications_read()','EXECUTE')
     OR has_function_privilege('anon','public.mark_all_notifications_read()','EXECUTE') THEN
    RAISE EXCEPTION 'Mark-all-read RPC grants are incorrect';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='topups_notify_created' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='withdrawals_notify_created' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='orders_notify_staff_created' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='topups_notify_customer_status' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='withdrawals_notify_customer_status' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='support_messages_notify' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='identity_verifications_notify_staff' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='orders_notify_customer_result' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'One or more notification event triggers are missing';
  END IF;

  IF position('customer_message=v_message' in pg_get_functiondef('private.notify_order_result()'::regprocedure))=0 THEN
    RAISE EXCEPTION 'Order notification response persistence must be preserved';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='notifications'
  ) THEN RAISE EXCEPTION 'Notifications must be enabled in Supabase Realtime'; END IF;
END $$;
