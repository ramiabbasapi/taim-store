create unique index if not exists identity_verifications_one_pending_per_user
on public.identity_verifications(user_id) where status='pending';
