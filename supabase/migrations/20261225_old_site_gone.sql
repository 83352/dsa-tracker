-- The old two-person site is retired; run this before strangers can join.
-- Its live feed sent unticks to anyone listening. The app uses the private channels instead.
alter publication supabase_realtime drop table public.progress;
-- Row rules don't cover TRUNCATE, so nobody signed in should hold it (nor the other two leftovers).
revoke truncate, references, trigger on public.leetcode_links, public.gfg_links from authenticated;
