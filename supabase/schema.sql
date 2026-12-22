-- DSA Tracker schema (applied to Supabase project "dsa-tracker").
-- Two people, each ticks their own problems; both can see each other's progress.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  created_at timestamptz not null default now()
);

create table public.progress (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  problem_id text not null check (problem_id ~ '^[a-z0-9-]{1,120}$'),
  done_at timestamptz not null default now(),
  primary key (user_id, problem_id)
);

alter table public.profiles enable row level security;
alter table public.progress enable row level security;

-- Members = accounts whose email ends in @dsa.tejam.tech (created by hand in the Supabase
-- dashboard; nobody can confirm a signup on that domain, so outsiders can never become members).
-- Members see everyone's progress and change only their own rows. Everyone else sees nothing.
create or replace function public.is_member() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'email') like '%@dsa.tejam.tech', false)
$$;

create policy "members read profiles" on public.profiles for select to authenticated
  using ((select public.is_member()));
create policy "members insert own profile" on public.profiles for insert to authenticated
  with check ((select public.is_member()) and (select auth.uid()) = id);
create policy "members update own profile" on public.profiles for update to authenticated
  using ((select public.is_member()) and (select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "members read progress" on public.progress for select to authenticated
  using ((select public.is_member()));
create policy "members insert own progress" on public.progress for insert to authenticated
  with check ((select public.is_member()) and (select auth.uid()) = user_id);
create policy "members delete own progress" on public.progress for delete to authenticated
  using ((select public.is_member()) and (select auth.uid()) = user_id);

-- Live updates; full row on delete so the partner's untick carries problem_id.
alter table public.progress replica identity full;
alter publication supabase_realtime add table public.progress;

-- LeetCode auto-tick (Edge Function "leetcode"). One LeetCode username per member; only the
-- function (service role) writes here. Members can read both links.
create table public.leetcode_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_-]{1,40}$'),
  watermark bigint,            -- newest LeetCode submission timestamp already processed
  checked_at timestamptz,      -- last time LeetCode was asked
  linked_at timestamptz not null default now()
);
alter table public.leetcode_links enable row level security;
create policy "members read leetcode links" on public.leetcode_links for select to authenticated
  using ((select public.is_member()));
revoke insert, update, delete on public.leetcode_links from anon, authenticated;

-- GeeksforGeeks auto-tick: same shape, same Edge Function (site "gfg").
create table public.gfg_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_.-]{1,60}$'),
  watermark bigint,
  checked_at timestamptz,
  linked_at timestamptz not null default now()
);
alter table public.gfg_links enable row level security;
create policy "members read gfg links" on public.gfg_links for select to authenticated
  using ((select public.is_member()));
revoke insert, update, delete on public.gfg_links from anon, authenticated;

-- Background sync every 15 minutes (both sites).
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
select cron.schedule('leetcode-sync', '*/15 * * * *', $$select net.http_post(
  url := 'https://sxcpqberkijtjymsdgvt.supabase.co/functions/v1/leetcode',
  headers := '{"Content-Type":"application/json"}'::jsonb,
  body := '{"action":"sync"}'::jsonb,
  timeout_milliseconds := 20000)$$);
