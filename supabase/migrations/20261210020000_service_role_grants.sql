-- The server (service_role, via the secret key) needs explicit table privileges.
-- Newer Supabase projects don't grant them automatically on tables created in SQL,
-- so without this every request fails with "permission denied for table rate_limits".
-- anon/authenticated stay revoked: the publishable key still can't touch these tables.
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.reports to service_role;
grant select, insert, update, delete on table public.rate_limits to service_role;
