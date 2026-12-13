# Deploying

The live copy runs at **https://dsa.tejam.tech**: static files in an `nginx:1.27-alpine` container on a VPS, behind Traefik, with Supabase (project `dsa-tracker`, region `ap-south-1`, free tier) as the backend.

## Site

From the repo root, with key-based SSH access to the VPS. The script is written for Git Bash on Windows (it calls Windows' OpenSSH by full path); change `SSH` and `SCP` at the top to run it elsewhere.

```bash
bash deploy/deploy.sh
```

The script:

1. copies `deploy/docker-compose.yml` and `deploy/nginx.conf` to `~/dsa-tracker/` on the server;
2. uploads the site files, with `?v=<hash>` added to `app.js` and `style.css` in `index.html`;
3. tests the nginx config, then runs `docker compose up -d` and reloads nginx;
4. downloads each file back from the live site and prints `OK` or `DIFF` per file.

The container joins the external Docker network `pangolin_frontend`; Traefik's file-provider config routes `dsa.tejam.tech` to `http://dsa-tracker:80`. That route lives on the server, not in this repo.

## Supabase

| Piece | How to apply |
| --- | --- |
| Schema, RLS, realtime, cron job | Run [`supabase/schema.sql`](../supabase/schema.sql) in the SQL editor of a new project |
| `signup` function | `supabase functions deploy signup --no-verify-jwt` |
| `leetcode` function | `supabase functions deploy leetcode --no-verify-jwt` (it checks the member JWT itself) |

Both functions need JWT verification off: `signup` is called before anyone has a session, and `leetcode`'s `sync` action is called by pg_cron.

## Run your own copy

The domain `dsa.tejam.tech` is written into the code in several places. To run the app for two other people on your own domain and Supabase project, change:

| File | What |
| --- | --- |
| `config.js` | `SUPABASE_URL` and `SUPABASE_KEY` (your project's publishable key) |
| `supabase/schema.sql` | the domain in `is_member()`, and the function URL in the `cron.schedule` call |
| `supabase/functions/signup/index.ts` | `DOMAIN`, `ORIGINS` |
| `supabase/functions/leetcode/index.ts` | `DOMAIN`, `SITE_DATA`, `ORIGINS` |
| `deploy/deploy.sh` | `HOST` and the live URL in the check loop, or host the static files anywhere else |

`MAX_USERS` in the `signup` function sets how many accounts can ever be created (2).

Any static host works: the site is plain files with no build step. Keep `Cache-Control: no-cache` on the site files (see [`deploy/nginx.conf`](../deploy/nginx.conf)), or phones will keep running an old `app.js`.

## Testing against production safely

- UI changes: test in `dev.html` (mock backend), see the README.
- RLS changes: impersonate a member in SQL inside a transaction that is rolled back.
- The service worker can't be tested from the local preview; check it on the live site.
