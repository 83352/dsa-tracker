# HANDOFF: DSA Mates (2026-12-30)

## State
- **Live since 2026-12-27:** the overhaul, commit `69c2d03` on `public`, site version `0b18a5136f`, https://dsamates.vercel.app. New SQL and all five functions are live too. Sign-up open, cap 100, 8 accounts.
- **Checked after the release:** the site signed out (also offline), every function answers, the background auto-tick ran without errors, all 8 accounts can read their data. Not tried with a real account: a sign-up, "Check now" in Settings, a recovery code.
- **Backup** from just before: `~/dsa-mates-backups/2026-12-27` (roles, schema, data). Report of the overhaul: `.audit/REPORT.md` in the worktree `.claude/worktrees/audit` (not in Git).

- **Not published yet (2026-12-30, branch `audit/overhaul`):** "Made by Teja" (LinkedIn) and "Found a problem?" (WhatsApp), as on dontbunk, under the footer of the home page, sheet, Settings and `how.html`. `npm test` passes. To publish: commit, push `public`, try the preview, then `main`.
- The main folder is on the old branch `v2`, 52 commits behind `main`. Work in `.claude/worktrees/audit`. `v2` has one commit `main` lacks: the docs saying the cap is 300.

## What the overhaul did
- **Nothing gets lost:** ticks and notes survive a fast close, two windows, an expired session, full storage and a server in trouble.
- **Phones:** details scroll by finger, no jumping home page, sideways iPhone, no zooming filters, colours in high contrast.
- **Server:** limits on the error log and on codes; auto-tick every 5 minutes with time limits; nightly clean-up. New SQL: `supabase/migrations/20261227_limits_and_cleanup.sql`.
- **Sign-ups from one network are looser than before:** 60 a day instead of 20, 200 tries an hour instead of 60, so that a whole class can join. One network could also take 60 of the 92 places left. The numbers: `supabase/functions/signup/index.ts`.
- **Search and data:** 112 problems got their difficulty, five paid NeetCode problems open a free copy, search by section, slug or @name.
- **Interface:** same look, clearer: home page shows how it works, note on the revisit day, 8 s Undo for an old tick, the friend's last solve, yellow dot for Up next, search that knows "bfs" and forgives a typo.
- **Tests:** `npm test` runs database, functions, build and the whole site in a real browser (before: no test of the site).

## If something is wrong
The old site is two production deployments back, so Instant Rollback isn't enough on the free plan: in Vercel's list of deployments, promote the production one of commit `3181966` (23 December). The database and the functions can stay: the old site works with them.

## Open
- `main` = `public` since 2026-12-27. A push to `main` goes live at once: push `public` first and try the preview.
- Delete the `dsa` DNS record of tejam.tech, if it is still there.
- Decide: "Tick all" for a group, for people with many old solves (it would date them all today and tell friends).
- Before 1,000 accounts: the stage table in `docs/BUGS.md`.
- Never tried: a real iPhone, a restore from a backup.
- Look at `select * from private.bugs` in the first week.

## Watch out
- The GitHub repository is PUBLIC. Backups hold password hashes: never inside this folder.
- Supabase "Allow new users to sign up" stays OFF, the Email provider ON.
- Old site: container `dsa-tracker` stopped, files in `~/dsa-tracker`, Traefik backup `dynamic_config.yml.before-dsa-retire-20261223121059`. SSH only with Windows `ssh.exe`.

## Key files
`CLAUDE.md` (map of the project), `docs/ARCHITECTURE.md`, `docs/DEPLOY.md`, `docs/BUGS.md`, `test/app.test.mjs` with `test/backend.mjs`.
