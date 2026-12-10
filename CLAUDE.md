# DSA Tracker

Shared checklist for Striver's A2Z (LeetCode-linked problems only) and NeetCode 250, used by Teja and his partner. Each problem opens on LeetCode; ticks sync live between the two accounts.

## Layout
- `index.html`, `style.css`, `app.js`, `config.js`: the whole site (static, no build step).
- `data/problems.json`: compact problem data, built by `scripts/build-data.mjs` from `raw/*.txt`.
- `raw/`: scraped source lists (neetcode.io NC250 tab; takeuforward A2Z sheet, LeetCode items only) + NeetCode's problemSiteData.json for difficulty lookup.
- `supabase/schema.sql`: tables `profiles`, `progress` + RLS (read all, write own rows) + realtime.
- `test/`: `mock-supabase.js` + `make-dev.mjs` (builds `dev.html`, which swaps supabase-js for the mock via an import map).

## Services
- Supabase project `dsa-tracker` (ref `sxcpqberkijtjymsdgvt`, ap-south-1, free tier). Publishable key in `config.js` is public by design.
- Vercel project `dsa-tracker`, live at https://dsa-tracker-tan.vercel.app. No CLI installed; deploy via the Vercel MCP `create_deployment` with inline files, then hash-compare live vs local.

## Run / test
- Rebuild data: `node scripts/build-data.mjs`
- Local: `python -m http.server 5500` in this folder; open `/index.html` (real backend) or `/dev.html` after `node test/make-dev.mjs` (mock backend, `window.__partner('two-sum')` simulates a partner tick).

## Conventions
- Problem id = LeetCode slug; a problem in both sheets shares one tick.
- Never type real credentials into the site from automation; test UI via `dev.html`, test RLS via SQL impersonation in a rolled-back transaction.
