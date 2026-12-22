# HANDOFF: DSA Mates / DSA Tracker (2026-12-22)

## State
- **Live and unchanged:** the private site at dsa.tejam.tech (`main`, 8cc848a): GfG + LeetCode auto-tick, "Did you solve it?" prompt.
- **Built, not live:** the public version on branch `public` (local only, not pushed). Database not migrated, functions not deployed, no Vercel project.

## What the public version does
- Sign-up (username, password, confirm), optional recovery email, up to 50 friends, invite links, opt-in Discover, Settings, block/report, delete account, privacy + terms pages.
- The sheet compares you with one friend at a time (picker next to the pink name). Progress is visible to accepted friends only.

## Tested (locally, fake or local backends)
- Database rules in a local Postgres; the four functions against fakes; every UI flow in `dev.html`, phone and desktop; the built site with its real security headers.
- **Not tested:** anything on real Supabase (live channels, cron, functions), Turnstile, Resend, the service worker, screen readers.
- The two phone screenshots in the README still show the old header.

## Next steps (each needs Teja's yes)
1. Push `public`, then follow "First launch" in `docs/DEPLOY.md`, in order.
2. Before 31 Dec 2026: Supabase's old service key stops at year end and the LIVE functions still use it. Deploying the new functions fixes it.
3. Before strangers join: drop the old site and its live feed, run `/security-review` and the Supabase security advisor.

## Teja does (about 20 min)
- Cloudflare Turnstile widget; Resend account + DNS on tejam.tech; connect GitHub to Vercel; pick a contact address for `privacy.html`.
- Check which age and privacy rules apply (users may be minors).
- Both current users: reconnect GfG once (Change, then Save) so older solves of the 85 moved problems tick. This also re-ticks solved problems you unticked by hand.

## Key files
`app.js`, `social.js`, `supabase/migrations/20261222_public.sql`, `supabase/functions/`, `docs/DEPLOY.md`, `docs/ARCHITECTURE.md`, `test/`.
