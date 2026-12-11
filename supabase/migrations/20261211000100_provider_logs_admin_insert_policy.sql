drop policy if exists provider_logs_admin_insert on public.provider_logs;
create policy provider_logs_admin_insert
on public.provider_logs
for insert
to authenticated
with check ((select private.has_permission('providers.manage')));
