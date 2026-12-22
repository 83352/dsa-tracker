-- DSA Mates: from "two people see everything" to "accepted friends see each other".
-- Run supabase/problems.sql where marked. Safe for the old two-person site: the two existing accounts
-- become friends, so everything it reads still comes back.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ---------- settings (server only) ----------
create table public.app_config (key text primary key, value text not null);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;
insert into public.app_config values
  ('signup_cap', '2'),                                            -- closed until raised
  ('sync_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')); -- lets only pg_cron run the background sync

-- ---------- the sheet: ticks must be on a real problem (stops junk rows) ----------
create table public.problems (id text primary key);
alter table public.problems enable row level security;
revoke all on public.problems from anon, authenticated;
--@@problems@@
alter table public.progress add constraint progress_problem_fk foreign key (problem_id) references public.problems (id);

-- ---------- profiles ----------
alter table public.profiles
  add column username text,
  add column discoverable boolean not null default false,
  add column last_seen timestamptz not null default now();
update public.profiles p set username = split_part(u.email, '@', 1) from auth.users u where u.id = p.id;
alter table public.profiles alter column username set not null;
alter table public.profiles add constraint profiles_username_key unique (username);
alter table public.profiles add constraint profiles_username_ok check (username ~ '^[a-z0-9_]{3,20}$');
create index profiles_discover on public.profiles (last_seen desc) where discoverable;

-- Names nobody may take. Kept short on purpose: substring rules hit real names (Akshit, Harshit).
create function private.name_allowed(p_name text) returns boolean language sql immutable set search_path = '' as $$
  select regexp_replace(lower(p_name), '[^a-z0-9]', '', 'g') !~ '(fuck|bitch|cunt|nigger|nigga|faggot|porn|chutiya|madarchod|bhenchod|benchod)'
     and regexp_replace(lower(p_name), '[^a-z0-9]', '', 'g') !~ '^(admin|administrator|root|system|support|help|moderator|mod|staff|official|dsamates|dsamate|dsatracker|leetcode|geeksforgeeks|neetcode|takeuforward|striver|anonymous|null|undefined)[0-9]*$'
$$;
create function private.check_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.display_name := btrim(regexp_replace(new.display_name, '[[:cntrl:]\u200b-\u200f\u202a-\u202e\u2066-\u2069]', '', 'g'));
  if tg_op = 'INSERT' and not private.name_allowed(new.username) then raise exception 'That username isn''t allowed.' using errcode = 'check_violation'; end if;
  if (tg_op = 'INSERT' or new.display_name is distinct from old.display_name) and not private.name_allowed(new.display_name) then
    raise exception 'That name isn''t allowed.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger check_profile before insert or update of username, display_name on public.profiles
  for each row execute function private.check_profile();

-- ---------- friends ----------
create table public.friendships (
  a uuid not null references auth.users (id) on delete cascade,
  b uuid not null references auth.users (id) on delete cascade,
  requested_by uuid not null,
  accepted_at timestamptz,             -- null = still a request
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b),
  check (requested_by in (a, b))
);
create index friendships_b on public.friendships (b);
create table public.blocks (
  blocker uuid not null references auth.users (id) on delete cascade,
  blocked uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);
create index blocks_blocked on public.blocks (blocked);
create table public.reports (
  id bigint generated always as identity primary key,
  reporter uuid references auth.users (id) on delete set null,
  reported uuid references auth.users (id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now()
);
create index reports_reporter on public.reports (reporter);
create index reports_reported on public.reports (reported);
-- Only the functions below touch these.
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
revoke all on public.friendships, public.blocks, public.reports from anon, authenticated;

-- The two people already here are friends.
insert into public.friendships (a, b, requested_by, accepted_at)
  select p.id, q.id, p.id, now() from public.profiles p join public.profiles q on p.id < q.id;

-- ---------- recovery email (optional; code columns are server only) ----------
create table public.recovery_emails (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text check (char_length(email) <= 254),   -- verified address
  pending_email text check (char_length(pending_email) <= 254),
  code_hash text,
  code_expires timestamptz,
  code_tries int not null default 0
);
alter table public.recovery_emails enable row level security;
revoke all on public.recovery_emails from anon, authenticated;
grant select (user_id, email, pending_email) on public.recovery_emails to authenticated;
create policy "own recovery email" on public.recovery_emails for select to authenticated
  using ((select public.is_member()) and (select auth.uid()) = user_id);

-- ---------- rate limits ----------
create table private.hits (kind text not null, key text not null, at timestamptz not null default now());
create index hits_lookup on private.hits (kind, key, at);
-- Records one use and says whether it is within the limit. Refused uses are not recorded.
create function private.take(p_kind text, p_key text, p_max int, p_window interval) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_kind || ':' || p_key, 0));
  delete from private.hits where at < now() - interval '2 days';
  if (select count(*) from private.hits where kind = p_kind and key = p_key and at > now() - p_window) >= p_max then return false; end if;
  insert into private.hits (kind, key) values (p_kind, p_key);
  return true;
end $$;
revoke all on function private.take(text, text, int, interval) from public, anon, authenticated;
create function public.take_hit(p_kind text, p_key text, p_max int, p_seconds int) returns boolean
language sql security definer set search_path = '' as $$ select private.take(p_kind, p_key, p_max, make_interval(secs => p_seconds)) $$;
revoke all on function public.take_hit(text, text, int, int) from public, anon, authenticated;
grant execute on function public.take_hit(text, text, int, int) to service_role;

-- ---------- who may see whom ----------
create function private.are_friends(p_other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships f
    where f.a = least((select auth.uid()), p_other) and f.b = greatest((select auth.uid()), p_other) and f.accepted_at is not null)
$$;
-- My friends as a set: lets RLS check many rows with one lookup.
create function private.friend_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select case when f.a = (select auth.uid()) then f.b else f.a end from public.friendships f
  where (select auth.uid()) in (f.a, f.b) and f.accepted_at is not null
$$;
revoke all on function private.are_friends(uuid), private.friend_ids(), private.name_allowed(text), private.check_profile() from public, anon;
grant execute on function private.are_friends(uuid), private.friend_ids() to authenticated;

drop policy "members read profiles" on public.profiles;
drop policy "members insert own profile" on public.profiles;
drop policy "members read progress" on public.progress;
drop policy "members read leetcode links" on public.leetcode_links;
drop policy "members read gfg links" on public.gfg_links;
create policy "self and friends read profiles" on public.profiles for select to authenticated
  using ((select public.is_member()) and (id = (select auth.uid()) or id in (select private.friend_ids())));
create policy "self and friends read progress" on public.progress for select to authenticated
  using ((select public.is_member()) and (user_id = (select auth.uid()) or user_id in (select private.friend_ids())));
create policy "self and friends read leetcode links" on public.leetcode_links for select to authenticated
  using ((select public.is_member()) and (user_id = (select auth.uid()) or user_id in (select private.friend_ids())));
create policy "self and friends read gfg links" on public.gfg_links for select to authenticated
  using ((select public.is_member()) and (user_id = (select auth.uid()) or user_id in (select private.friend_ids())));

-- Clients may only change their name and the Discover switch. Accounts are created by the "signup" function.
revoke all on public.profiles, public.progress, public.leetcode_links, public.gfg_links from anon;
revoke all on public.profiles from authenticated;
grant select (id, username, display_name, discoverable, created_at) on public.profiles to authenticated;
grant update (display_name, discoverable) on public.profiles to authenticated;
revoke all on public.progress from authenticated;
grant select, delete on public.progress to authenticated;
grant insert (user_id, problem_id) on public.progress to authenticated;  -- done_at is always the server's clock

-- ---------- what the app calls ----------
create function private.me() returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_member() or not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;
revoke all on function private.me() from public, anon, authenticated;

create function private.friend_count(p_user uuid) returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.friendships where p_user in (a, b) and accepted_at is not null $$;
revoke all on function private.friend_count(uuid) from public, anon, authenticated;

-- Everyone I am connected to. kind: friend | received | sent | blocked. Totals only for friends.
create function public.my_people(p_since timestamptz default null)
returns table (id uuid, username text, display_name text, kind text, solved int, today int, since timestamptz)
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  update public.profiles p set last_seen = now() where p.id = v_me and p.last_seen < now() - interval '10 minutes';
  return query
    select p.id, p.username, p.display_name,
      case when f.accepted_at is not null then 'friend' when f.requested_by = v_me then 'sent' else 'received' end,
      case when f.accepted_at is not null then (select count(*)::int from public.progress g where g.user_id = p.id) end,
      case when f.accepted_at is not null and p_since is not null then (select count(*)::int from public.progress g where g.user_id = p.id and g.done_at >= p_since) end,
      coalesce(f.accepted_at, f.created_at)
    from public.friendships f join public.profiles p on p.id = case when f.a = v_me then f.b else f.a end
    where v_me in (f.a, f.b)
    union all
    select p.id, p.username, p.display_name, 'blocked', null, null, b.created_at
    from public.blocks b join public.profiles p on p.id = b.blocked where b.blocker = v_me;
end $$;

-- Returns: sent | accepted (they had asked me) | already | self | unknown | full | their_full | slow
create function public.add_friend(p_username text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me(); v_other uuid; v_row public.friendships;
begin
  select p.id into v_other from public.profiles p where p.username = lower(btrim(p_username));
  if v_other = v_me then return 'self'; end if;
  if v_other is null or exists (select 1 from public.blocks where (blocker, blocked) in ((v_me, v_other), (v_other, v_me))) then
    -- counted too, so this can't be used to list usernames quickly
    if not private.take('friend', v_me::text, 30, interval '1 day') then return 'slow'; end if;
    return 'unknown';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fr:' || least(v_me, v_other), 0));
  perform pg_advisory_xact_lock(hashtextextended('fr:' || greatest(v_me, v_other), 0));
  select * into v_row from public.friendships f where f.a = least(v_me, v_other) and f.b = greatest(v_me, v_other);
  if found and (v_row.accepted_at is not null or v_row.requested_by = v_me) then return 'already'; end if;
  if private.friend_count(v_me) >= 50 then return 'full'; end if;
  if v_row.a is not null then
    if private.friend_count(v_other) >= 50 then return 'their_full'; end if;
    update public.friendships f set accepted_at = now() where f.a = v_row.a and f.b = v_row.b;
    return 'accepted';
  end if;
  if not private.take('friend', v_me::text, 30, interval '1 day') then return 'slow'; end if;
  insert into public.friendships (a, b, requested_by) values (least(v_me, v_other), greatest(v_me, v_other), v_me);
  return 'sent';
end $$;

-- Accept a request someone sent me. Returns: accepted | gone | full | their_full
create function public.accept_friend(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  perform pg_advisory_xact_lock(hashtextextended('fr:' || least(v_me, p_user), 0));
  perform pg_advisory_xact_lock(hashtextextended('fr:' || greatest(v_me, p_user), 0));
  if not exists (select 1 from public.friendships f where f.a = least(v_me, p_user) and f.b = greatest(v_me, p_user)
    and f.requested_by = p_user and f.accepted_at is null) then return 'gone'; end if;
  if private.friend_count(v_me) >= 50 then return 'full'; end if;
  if private.friend_count(p_user) >= 50 then return 'their_full'; end if;
  update public.friendships f set accepted_at = now() where f.a = least(v_me, p_user) and f.b = greatest(v_me, p_user);
  return 'accepted';
end $$;

-- Unfriend, decline a request or cancel mine.
create function public.remove_friend(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  delete from public.friendships f where f.a = least(v_me, p_user) and f.b = greatest(v_me, p_user);
end $$;

create function public.block_user(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  if p_user = v_me then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('fr:' || least(v_me, p_user), 0));
  perform pg_advisory_xact_lock(hashtextextended('fr:' || greatest(v_me, p_user), 0));
  insert into public.blocks (blocker, blocked) values (v_me, p_user) on conflict do nothing;
  delete from public.friendships f where f.a = least(v_me, p_user) and f.b = greatest(v_me, p_user);
end $$;

create function public.unblock_user(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin delete from public.blocks where blocker = v_me and blocked = p_user; end $$;

create function public.report_user(p_user uuid, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.me();
begin
  if not private.take('report', v_me::text, 10, interval '1 day') then return 'slow'; end if;
  insert into public.reports (reporter, reported, reason) values (v_me, p_user, left(btrim(p_reason), 500));
  return 'ok';
end $$;

-- People who switched on "Show me in Discover". 20 a page; the 21st row only means "there is more".
create function public.discover(p_search text default '', p_page int default 0)
returns table (id uuid, username text, display_name text, solved int, kind text)
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.me();
  v_q text := replace(replace(replace(lower(left(btrim(coalesce(p_search, '')), 30)), '\', '\\'), '%', '\%'), '_', '\_');
begin
  return query
    select p.id, p.username, p.display_name,
      (select count(*)::int from public.progress g where g.user_id = p.id),
      case when f.a is null then 'none' when f.accepted_at is not null then 'friend' when f.requested_by = v_me then 'sent' else 'received' end
    from public.profiles p
    left join public.friendships f on f.a = least(v_me, p.id) and f.b = greatest(v_me, p.id)
    where p.discoverable and p.id <> v_me
      and not exists (select 1 from public.blocks b where (b.blocker, b.blocked) in ((v_me, p.id), (p.id, v_me)))
      and (v_q = '' or p.username like '%' || v_q || '%' or lower(p.display_name) like '%' || v_q || '%')
    order by p.last_seen desc, p.id
    limit 21 offset 20 * least(greatest(coalesce(p_page, 0), 0), 50);
end $$;

revoke all on function public.my_people(timestamptz), public.add_friend(text), public.accept_friend(uuid), public.remove_friend(uuid),
  public.block_user(uuid), public.unblock_user(uuid), public.report_user(uuid, text), public.discover(text, int) from public, anon;
grant execute on function public.my_people(timestamptz), public.add_friend(text), public.accept_friend(uuid), public.remove_friend(uuid),
  public.block_user(uuid), public.unblock_user(uuid), public.report_user(uuid, text), public.discover(text, int) to authenticated;

-- ---------- live ticks: one private channel per person, "progress:<user id>" ----------
-- One message per statement, so a big first sync is one message, not hundreds.
create function private.send_ticks() returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select t.user_id, jsonb_agg(jsonb_build_object('id', t.problem_id, 'at', t.done_at)) as list from changed t group by t.user_id loop
    perform realtime.send(jsonb_build_object(case when tg_op = 'DELETE' then 'del' else 'add' end, r.list), 'ticks', 'progress:' || r.user_id, true);
  end loop;
  return null;
exception when others then return null; -- never lose a tick because the live message failed
end $$;
revoke all on function private.send_ticks() from public, anon, authenticated;
create trigger ticks_added after insert on public.progress referencing new table as changed for each statement execute function private.send_ticks();
create trigger ticks_removed after delete on public.progress referencing old table as changed for each statement execute function private.send_ticks();

create function private.can_watch(p_topic text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid;
begin
  if p_topic !~ '^progress:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return false; end if;
  v_user := substr(p_topic, 10)::uuid;
  return public.is_member() and (v_user = auth.uid() or private.are_friends(v_user));
end $$;
revoke all on function private.can_watch(text) from public, anon;
grant execute on function private.can_watch(text) to authenticated;
create policy "watch own and friends ticks" on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and (select private.can_watch((select realtime.topic()))));

-- ---------- background sync now proves it is ours ----------
select cron.schedule('leetcode-sync', '*/15 * * * *', $cron$select net.http_post(
  url := 'https://sxcpqberkijtjymsdgvt.supabase.co/functions/v1/leetcode',
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', (select value from public.app_config where key = 'sync_secret')),
  body := '{"action":"sync"}'::jsonb,
  timeout_milliseconds := 60000)$cron$);
create index leetcode_links_checked on public.leetcode_links (checked_at nulls first);
create index gfg_links_checked on public.gfg_links (checked_at nulls first);

-- Accounts the background sync should ask next: used the app in the last 14 days, longest-waiting first.
create function public.sync_due(p_site text, p_limit int)
returns table (user_id uuid, username text, watermark bigint, checked_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.user_id, l.username, l.watermark, l.checked_at from (
    select user_id, username, watermark, checked_at from public.leetcode_links where p_site = 'leetcode'
    union all
    select user_id, username, watermark, checked_at from public.gfg_links where p_site = 'gfg') l
  join public.profiles p on p.id = l.user_id
  where p.last_seen > now() - interval '14 days' and (l.checked_at is null or l.checked_at < now() - interval '10 minutes')
  order by l.checked_at nulls first limit p_limit
$$;
revoke all on function public.sync_due(text, int) from public, anon, authenticated;
grant execute on function public.sync_due(text, int) to service_role;
