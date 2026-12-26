# Deploying

Site on Vercel, everything else on Supabase (project `dsa-tracker`, region `ap-south-1`, free tier). **Status 2026-12-23: all steps are done and sign-up is open to 100 accounts.** The old site at dsa.tejam.tech is retired.

## First launch, in this order

1. Save a copy of the live data (see Backup).
2. Apply `supabase/migrations/20261222_public.sql`, with the line `--@@problems@@` replaced by the contents of `supabase/problems.sql`. The old site keeps working: its two accounts become friends.
3. Create the Vercel project `dsamates` from the GitHub repo (`vercel.json` holds the build and headers). Do this **before** step 4: the functions trust that address.
4. Deploy the five Edge Functions (`log` needs `20261226_error_log.sql` first), each together with `_shared/kit.ts` and with JWT verification off (they check the caller themselves).
5. Both existing accounts sign in on the new address and check their ticks.
6. Remove the old site: container, Traefik route, DNS record, its entry in `ORIGINS`, and `supabase/migrations/20261225_old_site_gone.sql` (drops its live feed). **Must happen before strangers can join**, because that feed leaks unticks.
7. Set `SIGNUP_OPEN = true` in `config.js` and deploy, then set the cap: `update public.app_config set value = '25' where key = 'signup_cap'`; later `'1000'`.

## Keys (set by hand, never in git)

| Where | Name | From |
| --- | --- | --- |
| Supabase, Edge Function secrets | `TURNSTILE_SECRET` | Cloudflare Turnstile widget. Without it sign-up answers "not open yet" |
| Supabase, Edge Function secrets | `RESEND_API_KEY` | Resend, after verifying the sending domain. Without it recovery emails are off |
| `config.js` | `TURNSTILE_KEY` (used once `SIGNUP_OPEN` is true) | The widget's public site key |

Also turn off "Allow new users to sign up" in Supabase Auth settings (accounts are made by the `signup` function). Leave the Email provider on: password sign-in needs it. Put a contact address in `privacy.html`.

## Publishing V2 (done 2026-12-23)

1. Apply `supabase/migrations/20261223_marks.sql` (adds one table, changes nothing else).
2. Merge `v2` into `public`, push, deploy production from `public`.
3. Both people open the site once online, so the new service worker replaces the old one.

## Every later change

- Site: `node scripts/build-site.mjs` builds `dist/`; Vercel runs it on every push. Its production branch is `main`, so until `public` is merged into `main`, pushing `public` makes only a preview and production is deployed by hand from `public`.
- Problem lists: after `node scripts/build-data.mjs`, apply `supabase/problems.sql` **before** deploying the site.
- Database: save a backup, then apply the new files in `supabase/migrations/` in date order. `supabase/schema.sql` and the files before it are already live and are never run again.
- Functions: always all five together, because they share `_shared/kit.ts`: `supabase functions deploy signup recover account leetcode log --no-verify-jwt`. Then try one of each: a sign-up, "Check now" in Settings, a recovery code.
- Database, functions and site can go live in any order: each works with the version before it (tested by running the tests with `SERVER_DIR` or `SITE_DIR` pointing at an older version).
- Supabase switches off the old `anon` and `service_role` keys in early 2027. The functions read the new `SUPABASE_SECRET_KEYS` and `SUPABASE_PUBLISHABLE_KEYS` first; if one of them still needs an old key, its log in Supabase says so.

## Backup

The free plan makes none. Before every database change, and about once a week, with the [Supabase CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) and Docker, and the session pooler's connection string from Supabase → Connect:

```sh
supabase db dump --remote="[CONNECTION_STRING]" -f roles.sql --role-only
supabase db dump --remote="[CONNECTION_STRING]" -f schema.sql
supabase db dump --remote="[CONNECTION_STRING]" -f data.sql --use-copy --data-only
```

- Keep the files outside the project folder. `data.sql` holds everyone's password hashes, notes and recovery emails.
- Not included: the timed jobs (`cron.schedule` lines in the migrations), the Edge Functions and their secrets.
- Try restoring once, into an empty project; the page above has the command.

## Testing safely

- `npm install` once, then `npm test` before every deploy. Nothing in it reaches the internet or the live project:
  - `test/db.test.mjs`: what each person may see and change, with the real SQL in an in-memory Postgres.
  - `test/functions.test.mjs`: the Edge Functions with the real SQL and fake outside sites (LeetCode, GeeksforGeeks, Turnstile, Resend).
  - `test/build.test.mjs`: what the build must stop, and what the development server must not share.
  - `test/app.test.mjs`: the built site in a real browser (Chrome, Edge or Playwright's Chromium), with the real SQL and functions behind it (`test/backend.mjs`).
- By hand: `npm run dev` and `dev.html` (mock backend), see the README. Don't share the folder with another server: it also holds `.git` and perhaps backups.
- On the live database: impersonate a member in SQL inside a transaction that is rolled back.
- The Browser pane can't register the service worker. Serve `dist/` with the headers from `vercel.json` and use headless Chrome.

## Run your own copy

1. In the SQL files, replace `dsa.tejam.tech` with a domain of yours (it only marks the accounts, no mail goes there) and the address of the Supabase project with that of your new one. Then run `supabase/schema.sql` and every file in `supabase/migrations/` in date order, with the line `--@@problems@@` in the first one replaced by the contents of `supabase/problems.sql`.
2. A new database accepts 2 accounts: `update public.app_config set value = '25' where key = 'signup_cap'`.
3. Replace the same two values, the site's address (`dsamates.vercel.app`) and the keys in `config.js`, `steps.js`, `app.js` (visit counts), `vercel.json` and `supabase/functions/_shared/kit.ts`; the site's address also in the `<head>` of the four HTML pages, and the contact address in `privacy.html`.
4. `node scripts/build-site.mjs` says if these files don't agree. This must find nothing: `grep -rnE "tejam|dsamates\.vercel|sxcpqberkijtjymsdgvt" --include=*.{js,html,json,ts,sql} . --exclude-dir={node_modules,dist,test}`.
5. Set the secrets (see Keys, and `MAIL_FROM`: the sender of the recovery emails), then deploy the functions and the site.
