# Deploying

Site on Vercel, everything else on Supabase (project `dsa-tracker`, region `ap-south-1`, free tier). **Status 2026-12-23: all steps are done and sign-up is open to 100 accounts.** The old site at dsa.tejam.tech is retired.

## First launch, in this order

1. Save a local copy of the live data in `backup/` (git ignores it).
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
- Problem lists: rerun `node scripts/problems-sql.mjs` and apply `supabase/problems.sql` **before** deploying the site.
- Supabase's old `service_role` key stops working at the end of 2026. The deployed functions already read the new `SUPABASE_SECRET_KEYS` first.

## Testing safely

- `npm install` once, then `npm test` before every deploy. Nothing in it reaches the internet or the live project:
  - `test/db.test.mjs`: what each person may see and change, with the real SQL in an in-memory Postgres.
  - `test/functions.test.mjs`: the Edge Functions with a fake database and fake outside sites.
  - `test/app.test.mjs`: the built site in a real browser (Chrome, Edge or Playwright's Chromium), with the real SQL and functions behind it (`test/backend.mjs`).
- By hand: `dev.html` (mock backend), see the README.
- On the live database: impersonate a member in SQL inside a transaction that is rolled back.
- The Browser pane can't register the service worker. Serve `dist/` with the headers from `vercel.json` and use headless Chrome.
- `dev.html` must load its import map before any preload link, or the real supabase-js can win over the mock (`make-dev.mjs` puts it first).

## Run your own copy

Change `config.js` (project URL and publishable key), the project URL in `vercel.json`, `SITE`/`DOMAIN`/`ORIGINS` in `supabase/functions/_shared/kit.ts`, the domain in `is_member()` and the function URL in the cron command.
