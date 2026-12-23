-- New accounts are listed in Discover (name, username, total solved) unless they turn it off in Settings.
-- Only the default changes: people who already have an account keep the choice they have.
alter table public.profiles alter column discoverable set default true;
