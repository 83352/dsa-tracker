# HANDOFF: DSA Mates (2026-12-23)

## State
- **V2 is live since 2026-12-23** at https://dsamates.vercel.app (branch `public`; `v2` is the same). What and why: `docs/V2.md`.
- `20261223_marks.sql` is applied to the live database; checked there that a friend can't read notes and still sees ticks.
- **Sign-up opened 2026-12-23, cap 100** (`app_config.signup_cap`). Old site dsa.tejam.tech retired the same day: container `dsa-tracker` stopped (files kept in `~/dsa-tracker`), Traefik backup `dynamic_config.yml.before-dsa-retire-20261223121059`, old live feed dropped, functions redeployed without the old address.
- LeetCode/GfG background sync confirmed running on the live database.

## V2 in short
**Sheet (published 2026-12-23):** it has the earlier layout back, because Teja preferred it: big counts and Up next beside the dot map, filters, sections that fold open. All V2 features stay. Checked in Chrome with example data at 320 to 1536 px, dark and light, no console errors.
Also in V2: search (/ or Ctrl K), offline use with a send queue, notes + Revisit, Progress page, undo/skip, theme choice, phone tab bar, home page, link preview image, installable.

## Tested
- Mock backend: tick/undo/refuse/offline/resend, notes, Revisit, prompt, filters, keyboard, sign-out, empty/full/slow/error states; 320 to 1280 px; light and dark; contrast.
- Built site under the real headers in Chrome: installs, opens with the server dead. Database tests (PGlite) and function tests pass.
- Live site in Chrome: installable, service worker active, opens offline, files match the build. (The Claude Browser pane can't register its service worker; ignore that error.)
- **Not tested:** signed in on the live address, live ticks between two devices, real phones, Turnstile, Resend.

**Friends and colors (published 2026-12-23):** you = green, friend = pink (blue/coral was tried and Teja went back the same day). Friends page has "Find a friend" from 10 friends; the sheet's friend menu lists today's solvers first (`byActivity`); "Also solved today" line for other friends; Discover's search box styling fixed. Test with `dev.html?rich&friends=N`.
**Several friends at once (published 2026-12-23):** up to 6 on a computer, 4 on a phone, picked with Compare several / Change friends on the sheet. One friend looks as before. No database change. Checked with example data at 320 to 1536 px.

**Discover (published 2026-12-23):** new accounts are listed by default (`20261224_listed_by_default.sql`, applied live); existing accounts keep their choice (Manu is off). Clearer empty message; sign-up, home and privacy text say it.

**Visit counts (published 2026-12-23):** Vercel Web Analytics is on in the project; `app.js` loads `/_vercel/insights/script.js` on dsamates.vercel.app only, one count per opening, address without # or ?.
**Counts and the live tick are confirmed by Teja on the new site.** SSH to the server works only with the Windows `ssh.exe`.

**Security review done by hand 2026-12-23** (RLS, functions, live grants, escaping): fixed the old live feed and a leftover TRUNCATE grant in `20261225_old_site_gone.sql`. First real Turnstile test = the first new account; if it fails, check `TURNSTILE_SECRET`.
**Published 2026-12-23:** Show/Hide password (`#auth-show`); red Sign out (`.btn.danger`); optional email on sign-up (`sendCode` in app.js, code entered in Settings); **error log**: `steps.js` (app) and `record()` in `kit.ts` (server) -> function `log` -> table `error_log`, view `private.bugs`. All tests pass. Stage checks: `docs/BUGS.md`.
**Published 2026-12-23:** `nudge.js`: prompts to install (phones/tablets) and add LeetCode/GfG usernames, one at a time, 'Not now' = 14 days, twice at most. **Published 2026-12-23:** `how.html` guide, Discover preloaded and kept on screen, Today lists removed, sections start folded, Expand all / Free links only removed, second friend is blue (`isTrio()`).
## Next steps
1. Confirm the first new sign-up works; Teja deletes the `dsa` DNS record of tejam.tech.
2. Password reset by email (Teja asked for it): code is built and live, waiting for Teja's Resend account, `tejam.tech` DNS records and `RESEND_API_KEY` in Supabase (sender `dsamates@tejam.tech`); merge `public` into `main` (with a yes); cap 1,000 after about a week.

## Watch out
- **Don't push `main` before that merge:** Vercel treats it as production.
- The GitHub repo is PUBLIC: it shows the server IP and Teja's commit email; no keys.

## Teja does before strangers join
Supabase "Allow new users to sign up" is OFF (confirmed 2026-12-23; Email provider still on). Turnstile site key and contact address are in the code (`SIGNUP_OPEN` in `config.js` shows or hides sign-up; the cap is the real limit). Teja says `TURNSTILE_SECRET` is set; it gets its first real test when sign-up opens. Left: Resend + DNS; age/privacy rules.
