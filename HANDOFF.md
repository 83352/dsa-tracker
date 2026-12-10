# HANDOFF: DSA Tracker (2026-12-10)

## State
- Live at **https://dsa.tejam.tech** (Oracle VPS vm-1): nginx container `dsa-tracker` in `~/dsa-tracker`, routed by Traefik's file provider (`~/pangolin/config/traefik/dynamic_config.yml`, backup `*.bak-dsa-20261210`). Let's Encrypt cert issued; HTTP redirects to HTTPS. Other sites (pangolin, catalogs) still 200.
- Login is username + password. Username `x` = Supabase account `x@dsa.tejam.tech`.
- Sign-up on the site ("New here? Create an account"): username (3–20 a-z/0-9/_) + password. Handled by Edge Function `signup` (`supabase/functions/signup/index.ts`, service role, `verify_jwt=false`), which creates a confirmed account and **closes after 2 accounts**. Tested: validation errors, dry run (2 slots left), CORS limited to dsa.tejam.tech + localhost:5500. The real create path runs on your first sign-up.
- Database (Supabase `dsa-tracker`): only `@dsa.tejam.tech` accounts can read or write; each person writes only their own ticks. Verified by SQL impersonation (rolled back): member sees partner's row, can't delete it, outsider sees 0 rows.
- Data: A2Z 438 (all; 164 link to takeuforward.org/practice/dsa/<slug>, marked TUF, no difficulty), NeetCode 250; 134 shared. Existing ticks kept (LeetCode ids unchanged).
- Old Vercel copy (dsa-tracker-tan.vercel.app): to be deleted by Teja in the Vercel dashboard (Settings → General → Delete Project). Until then it runs the old email-signup version; signups there get no data access.

## Next steps (Teja)
1. Both of you: open dsa.tejam.tech → "New here? Create an account" → pick username + password.
2. To allow a third account later, raise `MAX_USERS` in the function and redeploy it; to free a slot, delete a user in Supabase → Authentication → Users.

## Not yet verified
- A real sign-in on the live site (needs the accounts from step 1).

## Redeploy
`bash deploy/deploy.sh` from the repo root (copies files, restarts container, hash-checks live files).

## Key files
`app.js`, `index.html`, `style.css`, `config.js`, `data/problems.json`, `supabase/schema.sql`, `deploy/`, `test/mock-supabase.js`, `CLAUDE.md`
