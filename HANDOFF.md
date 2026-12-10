# HANDOFF: DSA Tracker (2026-12-10)

## Done
- Scraped NeetCode 250 (250 problems, 18 patterns) from neetcode.io and Striver A2Z from takeuforward.org (274 LeetCode-linked problems kept, 164 non-LeetCode dropped as requested). 134 problems are in both sheets and share one tick.
- Supabase project `dsa-tracker` with `profiles` + `progress`, RLS (everyone signed in reads, each person writes only own rows), realtime on `progress`. Advisor scan: 0 issues.
- Static site: email/password login, two tabs, per-section progress, scoreboard for both people, filters (search, difficulty, "partner done, me not"), live sync, mobile layout, light/dark.
- Deployed: https://dsa-tracker-tan.vercel.app (live files hash-match local).

## Verified
- RLS via SQL impersonation (rolled back): user B sees both users' rows, deleted 0 of A's rows.
- UI via `dev.html` mock: tick saves, partner tick appears live, counts update, filters work, 375px mobile OK.
- Live page loads login form, no console errors.

## Not yet verified
- Real two-account flow on the live site (needs Teja + partner to sign up).

## Next steps (Teja)
1. Supabase dashboard → Authentication → URL Configuration → Site URL = `https://dsa-tracker-tan.vercel.app` (otherwise the confirmation email link lands on localhost; the account still gets confirmed).
2. Both sign up on the site, confirm email, sign in.
3. Then Authentication → Sign In / Providers → turn off "Allow new users to sign up".

## Key files
`app.js`, `index.html`, `style.css`, `config.js`, `data/problems.json`, `scripts/build-data.mjs`, `supabase/schema.sql`, `test/mock-supabase.js`, `CLAUDE.md`
