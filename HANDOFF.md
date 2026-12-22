# HANDOFF: DSA Tracker (2026-12-22)

## Latest (2026-12-22): GeeksforGeeks auto-tick (LIVE)
- Same Edge Function `leetcode` with `site: gfg`, new table `gfg_links`, second Connect row in the app. Tested: function against live GfG with a fake DB, UI in `dev.html?rich`. Unknown LeetCode username now gives 404, not 502.
- Code360: solved list is private (401), so its 9 rows stay manual. TUF (108 rows): public profile gives only tier/topic totals; its API (backend-go.takeuforward.org) refuses calls from outside its site; no unofficial API found. Teja ruled out a browser extension and count matching. Open option: move free TUF rows to GfG copies, which sync.
- Live 2026-12-22: table `gfg_links` created, function `leetcode` v3, site deployed, pushed. Supabase reaches GfG (checked with a temporary fake link, since removed). Next: Teja and partner connect their GfG usernames in the app.

## Latest (2026-12-13): docs
- New `README.md` (product first: screenshots, features, local run with dev.html flags), `docs/ARCHITECTURE.md`, `docs/DEPLOY.md` (incl. what to change to run your own copy). 5 screenshots in `docs/screenshots/` from `dev.html?rich` (mock data, names "Teja"/"Partner"). PRODUCT.md jsdelivr line fixed. Committed and pushed.
- 2026-12-21: fixed faint check on unchecked boxes in dark mode. `.box path` never reached the path inside `<use>`, so the check was always drawn and hidden only by colour; dash props now sit on `.box svg` (they inherit), so the draw-in animation works too. `docs/screenshots/mobile-dark-list.png` still shows the old look.

## Latest (2026-12-21): free-link audit
- Audited all 453 A2Z links. LeetCode: 21 paid-only, 1 renamed slug (implement-strstr). New `raw/links.txt` overrides links by id (ticks kept): 19 -> GeeksforGeeks copy (chip GfG), strstr -> new slug, 2 with no free copy -> TUF+ chip (k-distinct-chars at most K, Trie II). New filter "Free links only" (`#f-access`); on phones filters sit two per row.
- TUF+ follow-up: on a free TUF account Submit on the 77 `isPremium` takeuforward problems asks for TUF+. Matched each on statement: 64 -> GfG, 9 -> Code360 (new chip C360), 4 -> TUF+ (odd digits, largest digit, unique-BT requirements, heapify). Totals 99 overrides, 6 TUF+; Free links only = 447. Slight variants listed in a links.txt comment.
- Verified in `dev.html?rich` (desktop + 375px). Deployed and pushed 2026-12-22 (with the dark-mode check fix).

## State
- **Deployed 2026-12-11** to https://dsa.tejam.tech (commit e5956fd; code on private GitHub repo 83352/dsa-tracker). All file hashes match; font served as font/woff2; SW cache now `dsa-tracker-v2`. Deploy script now also copies `fonts/`.
- **Redesign: "Morning muggulu"** (Impeccable, chosen by Teja). The sheet is drawn as a rice-flour kolam dot grid: green dot = you, pink = partner, a drawn loop round a dot where both solved and round a section both finished. Turmeric is used only for Up next.
- Hero: both people's counts + Today, an **Up next** card (first unsolved in the section you last ticked; Open / Mark solved), the dot map (tap a section to jump), and a "today" strip for each person. On phones Up next becomes a bottom bar once the card scrolls away.
- Section headers: both tallies + a small dot strip. Rows: comfortable 60px, check draws in. Partner live tick still tints the row + toast. Filters unchanged.
- Motion: springs via `linear()`, transform/opacity only, number roll-ins, loop draws; reduced motion honoured. ~6.4 ms per tick with all 453 rows open.

## Fixed issue (2026-12-11)
- Teja's phone hung on "Drawing the dots…": his network blocks cdn.jsdelivr.net and the SW cache bump (v2) dropped the cached supabase-js. Fixed by self-hosting it in `vendor/` (SW v3), plus nginx Cache-Control (deploy/nginx.conf) and ?v=<hash> on app.js/style.css at deploy, because phones were running a heuristically cached old app.js. Boot steps also time out and name themselves on the fail screen.

## Not yet verified
- Real sign-in on the live backend (live sign-in screen loads; flows tested only in `dev.html`).
- Real 60 fps on a phone; reduced-motion visuals; SW offline caching of the font on the live site.

## Next steps (Teja)
1. Sign in on the live site and tick something; check it on your phone.
2. Installed app icon: remove and re-add the home-screen app to see the new icon (phones cache it).

## Test locally
`node test/make-dev.mjs`, serve on 5500, open `/dev.html`. Flags: `?auth`, `?noname`, `?solo`, `?slow`, `?fail`, `?rich` (lots of progress for both, some today). `__partner(id)` = partner tick; `__failNext = true` = next save fails.

## Key files
`app.js`, `index.html`, `style.css`, `DESIGN.md`, `test/mock-supabase.js`, `CLAUDE.md`. Old design is in git before e5956fd.

