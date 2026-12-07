-- TAIM STORE — 005: provider admin permissions and connection-test audit logs
-- Additive/replace-policy migration. No existing records are removed.
begin;

-- Let delegated administrators manage providers according to the existing permission model.
drop policy if exists prov_adm on public.providers;
create policy prov_adm on public.providers for all to authenticated
  using (public.has_permission('providers.manage'))
  with check (public.has_permission('providers.manage'));

-- Connection test events are writable only by provider managers; log viewers retain read access.
grant insert on public.provider_logs to authenticated;
drop policy if exists provider_logs_admin_insert on public.provider_logs;
create policy provider_logs_admin_insert on public.provider_logs
  for insert to authenticated
  with check (public.has_permission('providers.manage'));

commit;
