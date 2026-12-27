# Deploying

Site on Vercel, everything else on Supabase (project `dsa-tracker`, region `ap-south-1`, free tier). Live since 23 December 2026; sign-up is open to 100 accounts (`app_config.signup_cap`).

## Every change

- Site: `node scripts/build-site.mjs` builds `dist/`; Vercel runs it on every push. Its production branch is `main`, so until `public` is merged into `main`, pushing `public` makes only a preview. Try the preview: signing in and the sheet work there; sign-up, auto-tick and recovery don't, because the functions answer only to the live address. Then promote it to production: in Vercel's list of deployments, or `vercel promote <address of the preview>`. The same commit is built again and goes live.
- Going back: Instant Rollback in Vercel, or `vercel rollback`, brings back the production deployment before this one within seconds (the free plan goes back one step). After that a new deployment only goes live when you promote it. The database and the functions can stay: the older site works with them.
- Problem lists: after `node scripts/build-data.mjs`, apply `supabase/problems.sql` **before** deploying the site.
- Database: save a backup, then apply the new files in `supabase/migrations/` in date order. `supabase/schema.sql` and the files before it are already live and are never run again.
- Functions: always all five together, because they share `_shared/kit.ts`: `supabase functions deploy signup recover account leetcode log --no-verify-jwt --remote=sxcpqberkijtjymsdgvt`. Then try one of each: a sign-up, "Check now" in Settings, a recovery code.
- Database, functions and site can go live in any order: each works with the version before it (tested by running the tests with `SERVER_DIR` or `SITE_DIR` pointing at an older version).
- Supabase says it is "deprecating" the old `anon` and `service_role` keys in early 2027. The functions read the new `SUPABASE_SECRET_KEYS` and `SUPABASE_PUBLISHABLE_KEYS` first; if one of them still needs an old key, its log in Supabase says so.

## Keys (set by hand, never in git)

| Where | Name | From |
| --- | --- | --- |
| Supabase, Edge Function secrets | `TURNSTILE_SECRET` | Cloudflare Turnstile widget. Without it sign-up answers "not open yet" |
| Supabase, Edge Function secrets | `RESEND_API_KEY` | Resend, after verifying the sending domain. Without it recovery emails are off |
| Supabase, Edge Function secrets | `MAIL_FROM` (optional) | The sender, if it isn't `DSA Mates <dsamates@tejam.tech>` |
| `config.js` | `TURNSTILE_KEY` (used once `SIGNUP_OPEN` is true) | The widget's public site key |

Also turn off "Allow new users to sign up" in Supabase Auth settings (accounts are made by the `signup` function). Leave the Email provider on: password sign-in needs it.

## Backup

The free plan makes none. Before every database change, and about once a week, with the [Supabase CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) and Docker, and the session pooler's connection string from Supabase → Connect:

```sh
supabase db dump --remote="[CONNECTION_STRING]" -f roles.sql --role-only
supabase db dump --remote="[CONNECTION_STRING]" -f schema.sql
supabase db dump --remote="[CONNECTION_STRING]" -f data.sql --use-copy --data-only -x storage.buckets_vectors -x storage.vector_indexes
```

- Version 2 of the CLI (`supabase --version`) knows no `--remote`: use `--project-ref sxcpqberkijtjymsdgvt` after `supabase login`, for the functions too, with `--use-api` if Docker isn't running.
- Without Docker, add `--dry-run`: it prints the `pg_dump` script instead (with a temporary password, so don't save or share it). On Windows write its option `--quote-all-identifier` with an `s` at the end.
- Keep the files outside the project folder. `data.sql` holds everyone's password hashes, notes and recovery emails.
- Not included: the timed jobs (`cron.schedule` lines in the migrations), the Edge Functions and their secrets.
- Try restoring once, into an empty project; the page above has the command. After a real restore, delete again the accounts that people deleted since that backup.

## Testing safely

- `npm install` once, then `npm test` before every deploy. Nothing in it reaches the internet or the live project:
  - `test/db.test.mjs`: what each person may see and change, with the real SQL in an in-memory Postgres 17, like the live database (PGlite 0.3; newer versions of PGlite are newer versions of Postgres).
  - `test/functions.test.mjs`: the Edge Functions with the real SQL and fake outside sites (LeetCode, GeeksforGeeks, Turnstile, Resend).
  - `test/build.test.mjs`: what the build must stop, and what the development server must not share.
  - `test/app.test.mjs`: the built site in a real browser (Chrome, Edge or Playwright's Chromium), with the real SQL and functions behind it (`test/backend.mjs`).
- By hand: `npm run dev` and `dev.html` (mock backend), see the README. Don't share the folder with another server: it also holds `.git` and perhaps backups.
- On the live database: impersonate a member in SQL inside a transaction that is rolled back.
- The Browser pane can't register the service worker. Serve `dist/` with the headers from `vercel.json` and use headless Chrome.

## Run your own copy

1. Create a Supabase project, and a Vercel project from your copy of the repository (`vercel.json` holds the build and the headers). You need both addresses below.
2. In the SQL files, replace `dsa.tejam.tech` with a domain of yours (it only marks the accounts, no mail goes there) and the address of the Supabase project with that of your new one. Then run `supabase/schema.sql` and every file in `supabase/migrations/` in date order, with the line `--@@problems@@` in the first one replaced by the contents of `supabase/problems.sql`.
3. A new database accepts 2 accounts: `update public.app_config set value = '25' where key = 'signup_cap'`.
4. Replace the same two values, the site's address (`dsamates.vercel.app`) and the keys in `config.js`, `steps.js`, `app.js` (visit counts), `vercel.json` and `supabase/functions/_shared/kit.ts`; the site's address also in the `<head>` of the four HTML pages, and the contact address in `privacy.html`. `test/` and `docs/BUGS.md` name them too: without those, `npm test` fails.
5. `node scripts/build-site.mjs` says if these files don't agree. This must find nothing: `grep -rnE "tejam|dsamates\.vercel|sxcpqberkijtjymsdgvt" --include=*.{js,html,json,ts,sql} . --exclude-dir={node_modules,dist,test}`.
6. Set the keys (see above), then deploy the functions and the site. `SIGNUP_OPEN` in `config.js` shows or hides sign-up.
