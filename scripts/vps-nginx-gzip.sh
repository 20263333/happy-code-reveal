#!/usr/bin/env bash
# Binosoz.tj — nginx бояд файлҳои барнома (JS, CSS) ва ҷавобҳои базаро фишурда
# фиристад. Бе ин браузер ҳар дафъа якчанд мегабайт матни нофишурда мегирад ва
# дар интернети суст ҳама чиз дер кушода мешавад. Такроран иҷро кардан бехатар аст.
set -euo pipefail

NGINX_CONF="${NGINX_CONF:-/etc/nginx/sites-available/binosoz}"
SNIPPET="${NGINX_GZIP_SNIPPET:-/etc/nginx/snippets/binosoz-gzip.conf}"
NGINX_BIN="${NGINX_BIN:-nginx}"

if [[ ! -f "$NGINX_CONF" ]]; then
  echo "Файли $NGINX_CONF ёфт нашуд, фишурдасозӣ сарфи назар мешавад."
  exit 0
fi

mkdir -p "$(dirname "$SNIPPET")"
# text/html ҳамеша фишурда мешавад; text/event-stream қасдан нест, то ҷавобҳои
# зиндаи AI бе таъхир расанд.
cat > "$SNIPPET" <<'CONF'
gzip on;
gzip_vary on;
gzip_proxied any;
gzip_comp_level 5;
gzip_min_length 1024;
gzip_types
    text/css
    text/javascript
    application/javascript
    application/x-javascript
    application/json
    application/manifest+json
    application/vnd.pgrst.object+json
    application/xml
    image/svg+xml
    font/ttf
    font/otf;
CONF

BACKUP="$(mktemp)"
cp "$NGINX_CONF" "$BACKUP"

if ! grep -qF "include $SNIPPET;" "$NGINX_CONF"; then
  if grep -q "client_max_body_size" "$NGINX_CONF"; then
    sed -i "/client_max_body_size/a \\    include $SNIPPET;" "$NGINX_CONF"
  else
    sed -i "0,/location \\/ {/s||    include $SNIPPET;\\n&|" "$NGINX_CONF"
  fi
  echo "Фишурдасозӣ ба $NGINX_CONF илова шуд."
else
  echo "Фишурдасозӣ аллакай дар $NGINX_CONF ҳаст."
fi

if ! command -v "$NGINX_BIN" &>/dev/null; then
  rm -f "$BACKUP"
  exit 0
fi

if "$NGINX_BIN" -t ${NGINX_TEST_ARGS:-} 2>/dev/null; then
  rm -f "$BACKUP"
  systemctl reload nginx 2>/dev/null || service nginx reload 2>/dev/null || true
  echo "Nginx аз нав бор шуд: файлҳо акнун фишурда фиристода мешаванд."
else
  cp "$BACKUP" "$NGINX_CONF"
  rm -f "$BACKUP"
  echo "Огоҳӣ: nginx танзими навро қабул накард, конфигуратсияи пешина баргардонида шуд."
  exit 1
fi
