-- V2: private notes and Revisit dates, one row per person and problem.
-- Only adds a table. Nothing that exists is changed, so the old site and the current app keep working.
create table public.problem_marks (
  user_id uuid not null references auth.users (id) on delete cascade,
  problem_id text not null references public.problems (id) on update cascade,
  note text not null default '' check (char_length(note) <= 2000),
  revisit_on date,
  stage smallint not null default 0 check (stage between 0 and 3),
  primary key (user_id, problem_id)
);
alter table public.problem_marks enable row level security;
revoke all on public.problem_marks from anon, authenticated;
grant select, insert, update, delete on public.problem_marks to authenticated;
-- Yours alone: friends see ticks, never notes.
create policy "own marks" on public.problem_marks for all to authenticated
  using (user_id = (select auth.uid()) and (select public.is_member()))
  with check (user_id = (select auth.uid()) and (select public.is_member()));
