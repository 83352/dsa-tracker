# Deploying

Site on Vercel, everything else on Supabase (project `dsa-tracker`, region `ap-south-1`, free tier). **Status 2026-12-22: nothing on this page has been done yet.** The private version still runs at dsa.tejam.tech from the `main` branch.

## First launch, in this order

1. Save a local copy of the live data in `backup/` (git ignores it).
2. Apply `supabase/migrations/20261222_public.sql`, with the line `--@@problems@@` replaced by the contents of `supabase/problems.sql`. The old site keeps working: its two accounts become friends.
3. Create the Vercel project `dsamates` from the GitHub repo (`vercel.json` holds the build and headers). Do this **before** step 4: the functions trust that address.
4. Deploy the four Edge Functions, each together with `_shared/kit.ts` and with JWT verification off (they check the caller themselves).
5. Both existing accounts sign in on the new address and check their ticks.
6. Remove the old site: container, Traefik route, DNS record, its entry in `ORIGINS`, and `alter publication supabase_realtime drop table public.progress`. **Must happen before strangers can join**, because that feed leaks unticks.
7. Set the cap: `update public.app_config set value = '25' where key = 'signup_cap'`; later `'1000'`.

## Keys (set by hand, never in git)

| Where | Name | From |
| --- | --- | --- |
| Supabase, Edge Function secrets | `TURNSTILE_SECRET` | Cloudflare Turnstile widget. Without it sign-up answers "not open yet" |
| Supabase, Edge Function secrets | `RESEND_API_KEY` | Resend, after verifying the sending domain. Without it recovery emails are off |
| `config.js` | `TURNSTILE_KEY` | The widget's public site key |

Also turn off email sign-ups in Supabase Auth settings; the site doesn't use them. Put a contact address in `privacy.html`.

## Every later change

- Site: `node scripts/build-site.mjs` builds `dist/`; Vercel runs it on every push to its production branch.
- Problem lists: rerun `node scripts/problems-sql.mjs` and apply `supabase/problems.sql` **before** deploying the site.
- Supabase's old `service_role` key stops working at the end of 2026. These functions read the new `SUPABASE_SECRET_KEYS` first; the ones live today do not.

## Testing safely

- UI: `dev.html` (mock backend), see the README.
- Database rules: `PGLITE_DIR=<folder with @electric-sql/pglite> node test/db.test.mjs` runs the schema and migration in a local database.
- Functions: `ESBUILD_DIR=<folder with esbuild> node test/functions.test.mjs`.
- On the live database: impersonate a member in SQL inside a transaction that is rolled back.
- The service worker can't be tested from the local preview; check it on the live site.

## Run your own copy

Change `config.js` (project URL and publishable key), the project URL in `vercel.json`, `SITE`/`DOMAIN`/`ORIGINS` in `supabase/functions/_shared/kit.ts`, the domain in `is_member()` and the function URL in the cron command.
