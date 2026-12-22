# HANDOFF: DSA Mates / DSA Tracker (2026-12-22)

## State
- **Live:** https://dsamates.vercel.app (Vercel project `dsamates`, deployed from branch `public`). Sign-up is closed (`signup_cap` = 2, no Turnstile key).
- **Live database migrated** (as two migrations, `public_1_problems` and `public_2_friends`) and all four Edge Functions deployed with the new key style, so the end-of-2026 key deadline is handled.
- **Old site still up:** dsa.tejam.tech, same database. Changing your display name there no longer works; ticks do.
- Backup of the data before the change: `backup/2026-12-22-live.json` (git ignores it).

## Checked live
- Privacy rules by rolled-back impersonation: friend sees ticks and hears live ones; stranger, pending request and signed-out see nothing. Functions refuse signed-out callers.
- Not tested: signed-in use of the new address, live ticks between two devices, Turnstile, Resend, service worker.

## Next steps
1. Both people sign in at the new address, check ticks, reinstall the app. Reconnect GfG once (Change, then Save); this also re-ticks solved problems unticked by hand.
2. Then, with Teja's yes: drop the old site (container, Traefik route, DNS, `ORIGINS`, `SITE_DATA`) and take `progress` out of `supabase_realtime`. Merge `public` into `main`.
3. `/security-review`, cap 25 for a week, then 1,000.

## Watch out
- **Don't push `main` before that merge:** Vercel treats `main` as production and would put the old code on dsamates.vercel.app. Pushing `public` only makes a preview; deploy production with the Vercel connector (`create_deployment`, ref `public`).
- The GitHub repo is PUBLIC (older notes said private). It shows the server IP and Teja's commit email; no keys.

## Teja does (about 20 min, before strangers join)
- Cloudflare Turnstile widget; Resend account + DNS on tejam.tech; contact address for `privacy.html`; check age and privacy rules.
- Supabase Auth: turn off "Allow new users to sign up". Leave the Email provider ON, or password sign-in stops.

## Key files
`app.js`, `social.js`, `supabase/migrations/20261222_public.sql`, `supabase/functions/`, `docs/DEPLOY.md`, `docs/ARCHITECTURE.md`, `test/`.
