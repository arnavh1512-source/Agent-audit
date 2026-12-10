-- Retention: personal-ish data is kept only as long as it's needed.
-- * rate_limits rows (salted IP hashes) are only useful for one window (1 hour);
--   anything older than a day is deleted on every hit.
-- * reports are deleted (not just hidden) once expired.

create index if not exists rate_limits_window_start_idx on public.rate_limits (window_start);

create or replace function public.hit_rate_limit(p_key text, p_window_seconds integer, p_limit integer)
returns table (allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.rate_limits;
begin
  delete from public.rate_limits where window_start < now() - interval '1 day';

  insert into public.rate_limits as rl (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update set
    count = case when rl.window_start <= now() - make_interval(secs => p_window_seconds) then 1 else rl.count + 1 end,
    window_start = case when rl.window_start <= now() - make_interval(secs => p_window_seconds) then now() else rl.window_start end
  returning * into r;
  return query select r.count <= p_limit, greatest(p_limit - r.count, 0), r.window_start + make_interval(secs => p_window_seconds);
end;
$$;

create or replace function public.delete_expired_reports()
returns integer
language sql
security invoker
set search_path = public
as $$
  with gone as (delete from public.reports where expires_at <= now() returning 1)
  select count(*)::integer from gone;
$$;

revoke all on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;
revoke all on function public.delete_expired_reports() from public, anon, authenticated;
grant execute on function public.delete_expired_reports() to service_role;
