# DSA Tracker

Shared checklist for Striver's A2Z (all 438 problems) and NeetCode 250, used by Teja and his partner. Each problem opens on LeetCode, or on takeuforward.org when it has no LeetCode version (ids `tuf-<slug>`); ticks sync live between the two accounts.

## Layout
- `index.html`, `style.css`, `app.js`, `config.js`: the whole site (static, no build step).
- `data/problems.json`: compact problem data, built by `scripts/build-data.mjs` from `raw/*.txt`.
- `raw/`: scraped source lists (neetcode.io NC250 tab; `a2z-all.txt` = every takeuforward A2Z practice problem: tufSlug|lcSlug|title|tier|step|sub) + NeetCode's problemSiteData.json for difficulty lookup.
- `supabase/schema.sql`: tables `profiles`, `progress` + RLS (read all, write own rows) + realtime.
- `test/`: `mock-supabase.js` + `make-dev.mjs` (builds `dev.html`, which swaps supabase-js for the mock via an import map).

## Services
- Supabase project `dsa-tracker` (ref `sxcpqberkijtjymsdgvt`, ap-south-1, free tier). Publishable key in `config.js` is public by design.
- Hosting: https://dsa.tejam.tech on the Oracle VPS (`ubuntu@140.245.207.101`, ~/dsa-tracker, nginx container on network `pangolin_frontend`, route in Traefik's `dynamic_config.yml`). Deploy with `bash deploy/deploy.sh`.
- Accounts: `<username>@dsa.tejam.tech`, created by the site's sign-up via Edge Function `signup` (capped at 2 accounts; deploy with the Supabase MCP `deploy_edge_function`, `verify_jwt: false`). RLS (`public.is_member()`) only lets that domain in.
- Old Vercel copy (project `dsa-tracker`, dsa-tracker-tan.vercel.app) is stale; Teja is deleting it in the Vercel dashboard (the connector can't delete projects).

## Run / test
- Rebuild data: `node scripts/build-data.mjs`
- Local: `python -m http.server 5500` in this folder; open `/index.html` (real backend) or `/dev.html` after `node test/make-dev.mjs` (mock backend, `window.__partner('two-sum')` simulates a partner tick).

## Conventions
- Problem id = LeetCode slug; a problem in both sheets shares one tick.
- Never type real credentials into the site from automation; test UI via `dev.html`, test RLS via SQL impersonation in a rolled-back transaction.
