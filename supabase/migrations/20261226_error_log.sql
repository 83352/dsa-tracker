-- Errors from the app and the Edge Functions. Written only by the functions, read only in the SQL editor.
create table public.error_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  side text not null check (side in ('app', 'server')),
  level text not null default 'error' check (level in ('error', 'warn')), -- warn = handled, but someone got stuck
  place text not null check (length(place) <= 120),
  message text not null check (length(message) <= 500),
  stack text check (length(stack) <= 3000),
  trail jsonb not null default '[]',   -- what happened just before, oldest first
  page text, version text, browser text,
  user_id uuid references auth.users (id) on delete cascade
);
create index error_log_at on public.error_log (at);
create index error_log_user on public.error_log (user_id);
alter table public.error_log enable row level security; -- no policies: nobody signed in can read or write it
revoke all on public.error_log from anon, authenticated;
grant insert on public.error_log to service_role;

-- One row per bug, worst first: select * from private.bugs;
create view private.bugs with (security_invoker = true) as
select level, side, place, max(message) as message, count(*) as times, count(distinct user_id) as people,
  min(at) as first_seen, max(at) as last_seen,
  (array_agg(version order by at desc))[1] as last_version,
  (array_agg(browser order by at desc))[1] as last_browser,
  (array_agg(stack order by at desc))[1] as last_stack,
  (array_agg(trail order by at desc))[1] as last_trail
from public.error_log
group by level, side, place, regexp_replace(message, '[0-9]+', '#', 'g')
order by level, count(distinct user_id) desc, count(*) desc;
revoke all on private.bugs from public, anon, authenticated;

select cron.schedule('error-log-cleanup', '17 21 * * *', $cron$delete from public.error_log where at < now() - interval '30 days'$cron$);
