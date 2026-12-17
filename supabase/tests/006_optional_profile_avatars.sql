-- Regression contract for optional profile avatar storage.
DO $$
DECLARE
  v_bucket storage.buckets%rowtype;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='profiles'
      AND column_name='avatar_url' AND is_nullable='YES'
  ) THEN
    RAISE EXCEPTION 'Profile avatar must remain optional';
  END IF;

  SELECT * INTO v_bucket FROM storage.buckets WHERE id='avatars';
  IF NOT FOUND THEN RAISE EXCEPTION 'avatars storage bucket is missing'; END IF;
  IF v_bucket.public IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Profile avatars must be publicly readable';
  END IF;
  IF v_bucket.file_size_limit IS DISTINCT FROM 2097152 THEN
    RAISE EXCEPTION 'Avatar upload size limit must be 2 MiB';
  END IF;
  IF NOT (v_bucket.allowed_mime_types @> array['image/jpeg','image/png','image/webp']::text[]) THEN
    RAISE EXCEPTION 'Avatar bucket must allow only supported image formats';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='avatars_public_read' AND cmd='SELECT'
  ) THEN RAISE EXCEPTION 'Public avatar read policy is missing'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='avatars_owner_insert' AND cmd='INSERT'
      AND with_check LIKE '%auth.uid%'
  ) THEN RAISE EXCEPTION 'Avatar upload must be restricted to the owner folder'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='avatars_owner_update' AND cmd='UPDATE'
      AND qual LIKE '%auth.uid%' AND with_check LIKE '%auth.uid%'
  ) THEN RAISE EXCEPTION 'Avatar replacement must be restricted to the owner folder'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='avatars_owner_delete' AND cmd='DELETE'
      AND qual LIKE '%auth.uid%'
  ) THEN RAISE EXCEPTION 'Avatar deletion must be restricted to the owner folder'; END IF;
END $$;
