# HANDOFF: DSA Mates (2026-12-27)

## State
- **Live:** commit `3181966` on `public` since 2026-12-23, https://dsamates.vercel.app. Sign-up open, cap 100, 8 accounts. Recovery emails work.
- **Not live yet:** the overhaul, on the local branch `audit/overhaul` only (nothing of it on GitHub, Vercel or Supabase). It continues `public` without conflicts.
- **Ready for release:** all 135 tests pass, reviewed several times. Full report: `.audit/REPORT.md` in the worktree `.claude/worktrees/audit` (not in Git).

## What the overhaul did
- **Nothing gets lost:** ticks and notes survive a fast close, two windows, an expired session, full storage and a server in trouble.
- **Phones:** details scroll by finger, no jumping home page, sideways iPhone, no zooming filters, colours in high contrast.
- **Server:** limits on the error log and on codes; auto-tick every 5 minutes with time limits; nightly clean-up. New SQL: `supabase/migrations/20261227_limits_and_cleanup.sql`.
- **Sign-ups from one network are looser than before:** 60 a day instead of 20, 200 tries an hour instead of 60, so that a whole class can join. One network could also take 60 of the 92 places left. The numbers: `supabase/functions/signup/index.ts`.
- **Search and data:** 112 problems got their difficulty, five paid NeetCode problems open a free copy, search by section, slug or @name.
- **Interface:** same look, clearer: home page shows how it works, note on the revisit day, 8 s Undo for an old tick, the friend's last solve, yellow dot for Up next, search that knows "bfs" and forgives a typo.
- **Tests:** `npm test` runs database, functions, build and the whole site in a real browser (before: no test of the site).

## Release (about 30 minutes, needs Teja)
1. Save a backup outside this folder: commands in `docs/DEPLOY.md`, "Backup".
2. `git fetch . audit/overhaul:public`, then `git push origin public`.
3. Run `20261227_limits_and_cleanup.sql` in Supabase (can be run again if it stops half way).
4. `supabase functions deploy signup recover account leetcode log --no-verify-jwt --remote=sxcpqberkijtjymsdgvt` (all five together).
5. Promote the preview of `public` to production in Vercel (`docs/DEPLOY.md`, also how to go back).
6. Try: a sign-up, "Check now" in Settings, a recovery code. `select jobname, schedule from cron.job` shows 4 jobs, `leetcode-sync` every 5 minutes.

## Open
- `main` is still the retired site, GitHub's default branch and Vercel's production branch. It can be fast-forwarded to `public`; until then don't push `main`.
- Delete the `dsa` DNS record of tejam.tech, if it is still there.
- Decide: "Tick all" for a group, for people with many old solves (it would date them all today and tell friends).
- Before 1,000 accounts: the stage table in `docs/BUGS.md`.
- Never tried: a real iPhone, a restore from a backup.

## Watch out
- The GitHub repository is PUBLIC. Backups hold password hashes: never inside this folder.
- Supabase "Allow new users to sign up" stays OFF, the Email provider ON.
- Old site: container `dsa-tracker` stopped, files in `~/dsa-tracker`, Traefik backup `dynamic_config.yml.before-dsa-retire-20261223121059`. SSH only with Windows `ssh.exe`.

## Key files
`CLAUDE.md` (map of the project), `docs/ARCHITECTURE.md`, `docs/DEPLOY.md`, `docs/BUGS.md`, `test/app.test.mjs` with `test/backend.mjs`.
