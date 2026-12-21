# HANDOFF: DSA Tracker (2026-12-21)

## Latest (2026-12-13): docs
- New `README.md` (product first: screenshots, features, local run with dev.html flags), `docs/ARCHITECTURE.md`, `docs/DEPLOY.md` (incl. what to change to run your own copy). 5 screenshots in `docs/screenshots/` from `dev.html?rich` (mock data, names "Teja"/"Partner"). PRODUCT.md jsdelivr line fixed. Committed and pushed.
- 2026-12-13: removed `.impeccable/` (Impeccable skill state: design.json, direction contract, mocks, review shots); old copies in git before this commit, untracked files in the Recycle Bin.
- Open: no LICENSE (README says nothing about one).
- 2026-12-21: fixed faint check on unchecked boxes in dark mode. `.box path` never reached the path inside `<use>`, so the check was always drawn and hidden only by colour; dash props now sit on `.box svg` (they inherit), so the draw-in animation works too. Not deployed yet. `docs/screenshots/mobile-dark-list.png` still shows the old look.

## Latest (2026-12-21): free-link audit
- Audited all 453 A2Z links. LeetCode: 21 paid-only, 1 renamed slug (implement-strstr). New `raw/links.txt` overrides links by id (ticks kept): 19 -> GeeksforGeeks copy (chip GfG), strstr -> new slug, 2 with no free copy -> TUF+ chip (k-distinct-chars at most K, Trie II). New filter "Free links only" (`#f-access`); on phones filters sit two per row.
- **Open:** 77 of 179 takeuforward pages carry `isPremium`. Logged out they all show the statement and editor; unknown whether a free TUF account can Submit them. Teja to check: log in, open takeuforward.org/practice/dsa/pattern-1, press Submit. If it is locked, those 77 need free copies or the TUF+ flag.
- Verified in `dev.html?rich` (desktop + 375px). Not deployed (neither is the dark-mode check fix).

## State
- **Deployed 2026-12-11** to https://dsa.tejam.tech (commit e5956fd; code on private GitHub repo 83352/dsa-tracker). All file hashes match; font served as font/woff2; SW cache now `dsa-tracker-v2`. Deploy script now also copies `fonts/`.
- **Redesign: "Morning muggulu"** (Impeccable, chosen by Teja). The sheet is drawn as a rice-flour kolam dot grid: green dot = you, pink = partner, a drawn loop round a dot where both solved and round a section both finished. Turmeric is used only for Up next.
- Hero: both people's counts + Today, an **Up next** card (first unsolved in the section you last ticked; Open / Mark solved), the dot map (tap a section to jump), and a "today" strip for each person. On phones Up next becomes a bottom bar once the card scrolls away.
- Section headers: both tallies + a small dot strip. Rows: comfortable 60px, check draws in. Partner live tick still tints the row + toast. Filters unchanged.
- Font: Anek Latin, self-hosted (`fonts/`, 45 KB, added to the SW shell). Icons + browser-tab favicon redrawn (`scripts/make-icons.py`). Cool light theme, warm dark; follows the system.
- Motion: springs via `linear()`, transform/opacity only, number roll-ins, loop draws; reduced motion honoured. ~6.4 ms per tick with all 453 rows open.
- DESIGN.md rewritten for the new world.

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

- 2026-12-10: A2Z has all 453 problems (15 `tuf-<slug>` rows restored). PWA deployed. LeetCode auto-tick (Edge Function `leetcode`, cron 15 min). PRODUCT.md confirmed (principle 5: encourage, don't rank).
