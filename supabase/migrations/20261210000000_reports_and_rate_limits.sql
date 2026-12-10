-- Agent Audit: reports and rate limits.
-- Security model: RLS is ON with NO policies, and table privileges are revoked from
-- anon/authenticated. Only the server, using the secret key (service role, which
-- bypasses RLS), can read or write. The publishable key can do nothing here.

create table if not exists public.reports (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{12}$'),
  target_url text not null check (char_length(target_url) <= 2048),
  final_url text not null check (char_length(final_url) <= 2048),
  score smallint not null check (score between 0 and 100),
  pages_audited smallint not null check (pages_audited >= 0),
  report jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index if not exists reports_expires_at_idx on public.reports (expires_at);

create table if not exists public.rate_limits (
  key text primary key check (key ~ '^[0-9a-f]{64}$'), -- salted SHA-256 of the client IP, never the raw IP
  window_start timestamptz not null,
  count integer not null check (count >= 0)
);

alter table public.reports enable row level security;
alter table public.rate_limits enable row level security;
revoke all on table public.reports from anon, authenticated;
revoke all on table public.rate_limits from anon, authenticated;

-- One atomic statement per hit: concurrent requests can't both read "4" and write "5".
create or replace function public.hit_rate_limit(p_key text, p_window_seconds integer, p_limit integer)
returns table (allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.rate_limits;
begin
  insert into public.rate_limits as rl (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update set
    count = case when rl.window_start <= now() - make_interval(secs => p_window_seconds) then 1 else rl.count + 1 end,
    window_start = case when rl.window_start <= now() - make_interval(secs => p_window_seconds) then now() else rl.window_start end
  returning * into r;
  return query select r.count <= p_limit, greatest(p_limit - r.count, 0), r.window_start + make_interval(secs => p_window_seconds);
end;
$$;

revoke all on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;
