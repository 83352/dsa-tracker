#!/usr/bin/env bash
# Copies the site to the VPS (dsa.tejam.tech). Run from the repo root: bash deploy/deploy.sh
set -euo pipefail
echo 'This branch is the public version, deployed by Vercel. dsa.tejam.tech runs the main branch.'; exit 1
SSH=/c/Windows/System32/OpenSSH/ssh.exe
SCP=/c/Windows/System32/OpenSSH/scp.exe
HOST=ubuntu@140.245.207.101
$SSH -o BatchMode=yes $HOST 'mkdir -p ~/dsa-tracker/site/data'
$SCP -q -o BatchMode=yes deploy/docker-compose.yml deploy/nginx.conf $HOST:dsa-tracker/
# index.html goes up with ?v=<hash> on app.js and style.css, so a deploy is never hidden by a cached old copy.
V=$(cat app.js style.css config.js | sha1sum | cut -c1-10)
TMP=$(mktemp -d)
sed -e "s|src=\"app.js\"|src=\"app.js?v=$V\"|" -e "s|href=\"style.css\"|href=\"style.css?v=$V\"|" index.html > "$TMP/index.html"
grep -q "app.js?v=$V" "$TMP/index.html" && grep -q "style.css?v=$V" "$TMP/index.html" || { echo "cache-busting failed"; exit 1; }
$SSH -o BatchMode=yes $HOST "mkdir -p ~/dsa-tracker/site/icons ~/dsa-tracker/site/fonts ~/dsa-tracker/site/vendor"
$SCP -q -o BatchMode=yes "$TMP/index.html" style.css app.js config.js sw.js manifest.json $HOST:dsa-tracker/site/
$SCP -q -o BatchMode=yes icons/*.png $HOST:dsa-tracker/site/icons/
$SCP -q -o BatchMode=yes fonts/*.woff2 $HOST:dsa-tracker/site/fonts/
$SCP -q -o BatchMode=yes vendor/*.js $HOST:dsa-tracker/site/vendor/
$SCP -q -o BatchMode=yes data/problems.json $HOST:dsa-tracker/site/data/
$SSH -o BatchMode=yes $HOST 'cd ~/dsa-tracker && sudo docker run --rm -v "$PWD/nginx.conf:/etc/nginx/conf.d/default.conf:ro" nginx:1.27-alpine nginx -t -q && sudo docker compose up -d --remove-orphans && sudo docker exec dsa-tracker nginx -s reload'
for f in index.html style.css app.js config.js sw.js manifest.json data/problems.json icons/icon-512.png fonts/anek-latin-latin.woff2 vendor/supabase-js-2.120.0.js; do
  src="$f"; [ "$f" = index.html ] && src="$TMP/index.html"
  a=$(sha1sum < "$src" | cut -c1-12); b=$(curl -s "https://dsa.tejam.tech/$f" | sha1sum | cut -c1-12)
  echo "$f $([ "$a" = "$b" ] && echo OK || echo "DIFF (live $b, local $a)")"
done
