# DSA Mates (was DSA Tracker)

**V2:** full redesign, live since 2026-12-23 (branch `public`), see `docs/V2.md`; publishing steps in `docs/DEPLOY.md`.

**Branches:** `public` = the public version, live at dsamates.vercel.app since 2026-12-22 (sign-up still closed). `main` = the old two-person site, still up at dsa.tejam.tech until both people have moved. Both use the same database. Don't push `main` until `public` is merged into it: Vercel treats `main` as production. Remaining launch steps in `docs/DEPLOY.md`. The Services notes below were written for the old site.

Shared checklist for Striver's A2Z (all 453 problems) and NeetCode 250, for groups of friends; Teja and his partner are the first two accounts. Each problem opens on LeetCode, or on takeuforward.org when it has no LeetCode version (ids `tuf-<slug>`; also used when a second TUF problem maps to a LeetCode problem already in the sheet, e.g. Morris Inorder vs Inorder); ticks sync live between the two accounts.

## Layout
- Site (static ES modules): `index.html`, `style.css`, `app.js` (sign-in, routing, start-up), `core.js` (state, event bus, helpers), `data.js` (loading, offline copy, tick queue, live ticks, notes), `sheet.js`, `details.js` (one problem), `palette.js` (search), `progress.js`, `social.js` (Friends, Discover, Settings), `links.js` (auto-tick), `home.js`, `theme.js` (classic script in `<head>`), `boot.js` (shows why the app didn't load), `config.js`. `privacy.html`, `terms.html`. `scripts/build-site.mjs` copies it to `dist/` for Vercel; `vercel.json` has the security headers (no inline scripts allowed). A new JS file goes into the lists in `build-site.mjs`, `sw.js` and `boot.js`. `fonts/anek-latin-latin.woff2`: the one webfont.
- `data/problems.json`: compact problem data, built by `scripts/build-data.mjs` from `raw/*.txt`.
- Installable app (PWA): `manifest.json`, `sw.js` (stamped files from cache, pages network-first for 2.5 s; supabase-js is self-hosted in `vendor/` (esbuild bundle of the pinned npm version; some networks block cdn.jsdelivr.net), never caches Supabase API calls), `icons/` drawn by `scripts/make-icons.py`. The Claude Browser pane cannot register service workers on localhost; test the SW on the live site.
- `raw/`: scraped source lists (neetcode.io NC250 tab; `a2z-all.txt` = every takeuforward A2Z practice problem: tufSlug|lcSlug|title|tier|step|sub) + NeetCode's problemSiteData.json for difficulty lookup. `links.txt` = hand-made link overrides (id|site|url|free/plus): paid-only LeetCode problems and isPremium TUF problems (Submit needs TUF+) swapped for a free GfG or Code360 (`C360`) copy, `plus` = TUF+ only (chip + hidden by the Free links only filter). Ids never change, so ticks survive.
- `supabase/schema.sql`: the original two-person database. `supabase/migrations/20261222_public.sql`: friends-only RLS, database functions, live channels. `20261223_marks.sql`: private notes + Revisit (`problem_marks`). `20261224_listed_by_default.sql`: new accounts are listed in Discover. `supabase/problems.sql` (from `scripts/problems-sql.mjs`): valid ids; apply it before deploying any sheet change. `supabase/functions/_shared/kit.ts` is deployed with every function.
- `test/db.test.mjs`, `test/functions.test.mjs`: see `docs/DEPLOY.md`.
- `test/`: `mock-supabase.js` + `make-dev.mjs` (builds `dev.html`, which swaps supabase-js for the mock via an import map). Mock flags: `?auth`, `?solo`, `?many`, `?full`, `?slow`, `?fail`, `?rich`, `?offline`, `?nomarks`, `?friends=N`; it stubs the signup fetch so dev never hits the real Edge Function.
- `README.md` (product-first, screenshots in `docs/screenshots/` captured from `dev.html?rich` with headless Chrome), `docs/ARCHITECTURE.md`, `docs/DEPLOY.md`. Keep them in step when features, setup or deploy change.
- `DESIGN.md`: the design system ("morning muggulu": the sheet as a rice-flour dot grid, green = you, pink = the friend being compared, a loop where both solved, turmeric = Up next only). `PRODUCT.md`: product facts. Design work uses the Impeccable skill (installed in `Desktop/design-project/.claude/skills/impeccable`; its launcher works when run from this folder).

- "Did you solve it?" prompt (`#ask`, app.js `rememberOpen`/`showAsk`): problem links need `data-open="<id>"`; opened ids live in localStorage per user; asked on return after progress + sync, skipped if ticked.
- Free TUF problems link to GfG where the statement matches (links.txt) so they auto-tick; 17 free + 6 TUF+ stay on TUF.

## Services
- Supabase project `dsa-tracker` (ref `sxcpqberkijtjymsdgvt`, ap-south-1, free tier). Publishable key in `config.js` is public by design.
- Hosting: https://dsa.tejam.tech on the Oracle VPS (`ubuntu@140.245.207.101`, ~/dsa-tracker, nginx container on network `pangolin_frontend`, route in Traefik's `dynamic_config.yml`). Deploy with `bash deploy/deploy.sh` (uploads index.html with `?v=<hash>` on app.js/style.css; nginx config in `deploy/nginx.conf` sends `Cache-Control: no-cache` for site files).
- Code: PUBLIC GitHub repo https://github.com/83352/dsa-tracker (`origin`, branch `main`).
- Accounts: `<username>@dsa.tejam.tech`, created by the site's sign-up via Edge Function `signup` (capped at 2 accounts; deploy with the Supabase MCP `deploy_edge_function`, `verify_jwt: false`). RLS (`public.is_member()`) only lets that domain in.
- Auto-tick (LeetCode + GeeksforGeeks): one Edge Function, `site` = `leetcode` (default) or `gfg`; GfG table `gfg_links`, ticks rows whose links.txt override is that GfG slug, times are IST. Code360 solved lists are private (401), so no sync. Edge Function `leetcode` (`supabase/functions/leetcode`, deploy with `verify_jwt: false`; it checks the member JWT itself for link/unlink). Table `leetcode_links` (client read-only). pg_cron job `leetcode-sync` POSTs `{"action":"sync"}` every 15 min; the app also syncs on open/return. Only submissions newer than the stored `watermark` tick, so manual unticks stick. LeetCode never ticks `tuf-` ids. Mock: `dev.html` stubs the function (username `nobody` = not found).
- Old Vercel copy (project `dsa-tracker`, dsa-tracker-tan.vercel.app) is stale; Teja is deleting it in the Vercel dashboard (the connector can't delete projects).

## Run / test
- Rebuild data: `node scripts/build-data.mjs`
- Local: `python -m http.server 5500` in this folder; open `/index.html` (real backend) or `/dev.html` after `node test/make-dev.mjs` (mock backend, `window.__partner('two-sum')` simulates a friend's tick).

## Conventions
- UI: the sheet keeps the first public version's layout (Teja preferred it to V2's side rail, 2026-12-23): counts + Up next beside the dot map, today, filters, then sections that fold open in place (`state.open`). Don't move it back to a rail. Up next = first unsolved in the section you last ticked in (uses `progress.done_at`); Today = ticks since local midnight. Ticks update rows in place (never re-render the list; keyboard focus must survive); animate only transform/opacity; honour prefers-reduced-motion; green = me, pink = the friends on the sheet (`state.crew`, up to 6, 4 on phones; `crew()` is what fits here, `isGroup()` when more than one; one friend keeps the simpler two-person view); other people are plain ink.
- Problem id = LeetCode slug; a problem in both sheets shares one tick.
- Never type real credentials into the site from automation; test UI via `dev.html`, test RLS via SQL impersonation in a rolled-back transaction.
