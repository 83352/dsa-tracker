#!/usr/bin/env bash
# Copies the site to the VPS (dsa.tejam.tech). Run from the repo root: bash deploy/deploy.sh
set -euo pipefail
SSH=/c/Windows/System32/OpenSSH/ssh.exe
SCP=/c/Windows/System32/OpenSSH/scp.exe
HOST=ubuntu@140.245.207.101
$SSH -o BatchMode=yes $HOST 'mkdir -p ~/dsa-tracker/site/data'
$SCP -q -o BatchMode=yes deploy/docker-compose.yml $HOST:dsa-tracker/
$SSH -o BatchMode=yes $HOST "mkdir -p ~/dsa-tracker/site/icons ~/dsa-tracker/site/fonts ~/dsa-tracker/site/vendor"
$SCP -q -o BatchMode=yes index.html style.css app.js config.js sw.js manifest.json $HOST:dsa-tracker/site/
$SCP -q -o BatchMode=yes icons/*.png $HOST:dsa-tracker/site/icons/
$SCP -q -o BatchMode=yes fonts/*.woff2 $HOST:dsa-tracker/site/fonts/
$SCP -q -o BatchMode=yes vendor/*.js $HOST:dsa-tracker/site/vendor/
$SCP -q -o BatchMode=yes data/problems.json $HOST:dsa-tracker/site/data/
$SSH -o BatchMode=yes $HOST 'cd ~/dsa-tracker && sudo docker compose up -d --remove-orphans'
for f in index.html style.css app.js config.js sw.js manifest.json data/problems.json icons/icon-512.png fonts/anek-latin-latin.woff2 vendor/supabase-js-2.120.0.js; do
  a=$(sha1sum < "$f" | cut -c1-12); b=$(curl -s "https://dsa.tejam.tech/$f" | sha1sum | cut -c1-12)
  echo "$f $([ "$a" = "$b" ] && echo OK || echo "DIFF (live $b, local $a)")"
done
