-- Room limits, nightly clean-ups, rights spelled out, names in Indian scripts, and whose name is shown. Only adds and replaces:
-- no row of anyone's progress, notes or friends is touched. Works with the site and the Edge Functions from before and after it.

do $$ begin
  if not exists (select 1 from public.problems) then raise exception 'public.problems is empty. Run supabase/problems.sql first, or no tick can be saved.'; end if;
end $$;

-- ---------- rights ----------
-- New Supabase projects no longer hand these out by themselves (existing ones stopped on 30 October 2026).
grant select on public.app_config to service_role;
grant select, insert on public.profiles to service_role;
grant select, insert on public.progress to service_role;
grant select, insert, update, delete on public.recovery_emails, public.leetcode_links, public.gfg_links to service_role;
grant select on public.leetcode_links, public.gfg_links to authenticated;

-- ---------- error log: never more than its share of the 500 MB ----------
create or replace function private.log_room() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.error_log where side = new.side and at > now() - interval '1 day') >= 3000 then return null; end if;
  return new;
end $$;
revoke all on function private.log_room() from public, anon, authenticated;
create or replace trigger log_room before insert on public.error_log for each row execute function private.log_room();

-- ---------- background jobs (times in UTC) ----------
select cron.alter_job((select jobid from cron.job where jobname = 'leetcode-sync'), schedule => '*/5 * * * *');
select cron.schedule('error-log-cleanup', '41 3 * * *', $cron$
  delete from public.error_log where at < now() - interval '30 days' or id <= (select id from public.error_log order by id desc offset 5000 limit 1)$cron$);
-- Codes nobody typed in, with the address they were sent to, and old counts of the limits.
select cron.schedule('daily-cleanup', '47 3 * * *', $cron$
  update public.recovery_emails set pending_email = null, code_hash = null, code_expires = null, code_tries = 0 where code_expires < now() - interval '1 day';
  delete from public.recovery_emails where email is null and pending_email is null;
  delete from private.hits where at < now() - interval '2 days'$cron$);
select cron.schedule('cron-history-cleanup', '53 3 * * *', $cron$delete from cron.job_run_details where start_time < now() - interval '7 days'$cron$);

-- ---------- names ----------
create or replace function private.check_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- The two joiners (200c, 200d) stay: names in Telugu, Malayalam and other scripts are spelled with them, and some emoji are
  -- made with them. A name of other invisible characters is left to the site, which shows the username instead.
  new.display_name := btrim(regexp_replace(new.display_name, '[[:cntrl:]\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]', '', 'g'));
  if new.display_name = '' then raise exception 'Enter a name people can see.' using errcode = 'check_violation'; end if;
  if tg_op = 'INSERT' and not private.name_allowed(new.username) then raise exception 'That username isn''t allowed.' using errcode = 'check_violation'; end if;
  if (tg_op = 'INSERT' or new.display_name is distinct from old.display_name) and not private.name_allowed(new.display_name) then
    raise exception 'That name isn''t allowed.' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- ---------- friends ----------
-- The name of someone who isn't listed in Discover stays theirs until they accept: asking them, or blocking them, shows
-- only the username that was typed in.
create or replace function public.my_people(p_since timestamptz default null)
returns table (id uuid, username text, display_name text, kind text, solved int, today int, since timestamptz)
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  update public.profiles p set last_seen = now() where p.id = v_me and p.last_seen < now() - interval '10 minutes';
  return query
    select p.id, p.username, case when f.accepted_at is null and f.requested_by = v_me and not p.discoverable then p.username else p.display_name end,
      case when f.accepted_at is not null then 'friend' when f.requested_by = v_me then 'sent' else 'received' end,
      case when f.accepted_at is not null then (select count(*)::int from public.progress g where g.user_id = p.id) end,
      case when f.accepted_at is not null and p_since is not null then (select count(*)::int from public.progress g where g.user_id = p.id and g.done_at >= p_since) end,
      coalesce(f.accepted_at, f.created_at)
    from public.friendships f join public.profiles p on p.id = case when f.a = v_me then f.b else f.a end
    where v_me in (f.a, f.b)
    union all
    select p.id, p.username, case when p.discoverable then p.display_name else p.username end, 'blocked', null, null, b.created_at
    from public.blocks b join public.profiles p on p.id = b.blocked where b.blocker = v_me;
end $$;
