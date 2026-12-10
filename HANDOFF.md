# HANDOFF: DSA Tracker (2026-12-10)

## State
- Live at **https://dsa.tejam.tech** (Oracle VPS vm-1, nginx container `dsa-tracker`, Traefik route). Redesign deployed 2026-12-10, hashes verified; live sign-in screen loads with the real backend.
- **Redesign done** ("reservation chart" direction, chosen by Teja via Impeccable): each problem row has two berth cells (you green, partner pink) that stamp in; a seat map shows the whole sheet for both of you (tap a section group to jump); sections show both tallies + a two-track extent bar; greenbar row banding; dark/light follow the system.
- New behaviour: ticks update rows in place (keyboard focus survives); a partner's live tick tints its row until you've seen it, plus a toast; first visit opens section 1; loading, error (with retry) and empty-filter states; `/` focuses search, Esc clears; tabs use arrow keys.
- Motion: spring stamps, FLIP section expand/collapse (interruptible), staggered entrances; transform/opacity only; reduced motion keeps short fades only. Measured 3–6 ms per section toggle and ~2.6 ms per tick with all 438 rows open (A2Z now has 453).
- Accounts: username + password; sign-up via Edge Function `signup`, capped at 2 accounts.

## Not yet verified
- A real sign-in / sign-up on the live site (needs your accounts).
- Real 60fps on a phone: the in-app browser pane throttles frames, so only main-thread cost was measured.
- The reduced-motion path was not checked visually (the pane can't emulate it).

## Next steps (Teja)
1. Both of you: open dsa.tejam.tech → "Create an account".
2. Open it on your phone once and tick something to check the feel.

## Test locally
`node test/make-dev.mjs`, serve the folder on 5500, open `/dev.html`. Flags: `?auth` (signed out), `?noname`, `?solo`, `?slow`, `?fail`. `__partner(id)` = partner tick; `__failNext = true` = next save fails.

## Redeploy
`bash deploy/deploy.sh` from the repo root.

## Key files
`app.js`, `index.html`, `style.css`, `DESIGN.md`, `PRODUCT.md`, `.impeccable/surfaces/index-html.md` (direction contract), `test/mock-supabase.js`, `CLAUDE.md`
- 2026-12-10: A2Z now has all 453 sheet problems. 15 distinct TUF problems that shared a LeetCode link with an earlier one (e.g. Morris Inorder) had been merged away; they are now separate `tuf-<slug>` rows. No existing ids changed. NC250 order verified identical to neetcode.io.
- 2026-12-10: Installable app (PWA). manifest.json + sw.js + icons/ deployed; SW verified active and caching on the live site. Not verified: the actual install prompt and offline open on a phone.
- 2026-12-10: LeetCode auto-tick. Connect your LeetCode username in your row; new accepted solves tick within 15 min (cron) or on app open. Verified: function reaches LeetCode from Supabase, cron→function works, RLS read ok, full UI flow in dev. Not verified: a real link with a real sign-in (I can't sign in).
