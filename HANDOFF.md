# HANDOFF: DSA Tracker (2026-12-10)

## State
- Live at **https://dsa.tejam.tech** (Oracle VPS vm-1): nginx container `dsa-tracker` in `~/dsa-tracker`, routed by Traefik's file provider (`~/pangolin/config/traefik/dynamic_config.yml`, backup `*.bak-dsa-20261210`). Let's Encrypt cert issued; HTTP redirects to HTTPS. Other sites (pangolin, catalogs) still 200.
- Login is username + password. Username `x` = Supabase account `x@dsa.tejam.tech`. No signup on the site.
- Database (Supabase `dsa-tracker`): only `@dsa.tejam.tech` accounts can read or write; each person writes only their own ticks. Verified by SQL impersonation (rolled back): member sees partner's row, can't delete it, outsider sees 0 rows.
- Data: A2Z 274 (LeetCode-linked only), NeetCode 250; 134 shared.
- Old Vercel copy (dsa-tracker-tan.vercel.app): to be deleted by Teja in the Vercel dashboard (Settings → General → Delete Project). Until then it runs the old email-signup version; signups there get no data access.

## Next steps (Teja)
1. Supabase dashboard → project dsa-tracker → Authentication → Users → Add user → Create new user:
   email `<username>@dsa.tejam.tech`, a password, tick "Auto Confirm User". Do it twice (you + her).
2. Sign in at dsa.tejam.tech with the username (part before @) and password. Display name defaults to the username.
3. Optional: Authentication → Sign In / Providers → turn off "Allow new users to sign up".

## Not yet verified
- A real sign-in on the live site (needs the accounts from step 1).

## Redeploy
`bash deploy/deploy.sh` from the repo root (copies files, restarts container, hash-checks live files).

## Key files
`app.js`, `index.html`, `style.css`, `config.js`, `data/problems.json`, `supabase/schema.sql`, `deploy/`, `test/mock-supabase.js`, `CLAUDE.md`
