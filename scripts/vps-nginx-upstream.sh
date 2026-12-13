#!/usr/bin/env bash
# Binosoz.tj — nginx-ро барои навсозии бе қатъ танзим мекунад: агар раванди асосӣ
# (порти 3000) ҳангоми навсозӣ ҷавоб надиҳад, дархост худкор ба раванди иловагӣ
# (порти 3001) мегузарад. Такроран иҷро кардан бехатар аст.
set -euo pipefail

NGINX_SITES_AVAILABLE="${NGINX_SITES_AVAILABLE:-/etc/nginx/sites-available}"
UPSTREAM_CONF="${UPSTREAM_CONF:-/etc/nginx/conf.d/binosoz-upstream.conf}"
NGINX_BIN="${NGINX_BIN:-nginx}"
PRIMARY_PORT="${PRIMARY_PORT:-3000}"
SWAP_PORT="${SWAP_PORT:-3001}"

if [[ ! -d "$NGINX_SITES_AVAILABLE" ]] || ! command -v "$NGINX_BIN" &>/dev/null; then
  echo "Nginx ёфт нашуд, танзими навсозии бе қатъ сарфи назар мешавад."
  exit 0
fi

BACKUP_DIR="$(mktemp -d)"
restore() {
  local saved
  for saved in "$BACKUP_DIR"/site-*; do
    [[ -f "$saved" ]] || continue
    cp "$saved" "$(cat "$saved.path")"
  done
  if [[ -f "$BACKUP_DIR/upstream" ]]; then cp "$BACKUP_DIR/upstream" "$UPSTREAM_CONF"; else rm -f "$UPSTREAM_CONF"; fi
}

[[ -f "$UPSTREAM_CONF" ]] && cp "$UPSTREAM_CONF" "$BACKUP_DIR/upstream"
mkdir -p "$(dirname "$UPSTREAM_CONF")"
cat > "$UPSTREAM_CONF" <<CONF
# Аз ҷониби scripts/vps-nginx-upstream.sh сохта шудааст.
upstream binosoz_app {
    # max_fails=0: nginx ҳеҷ гоҳ портро «мурда» ҳисоб намекунад — ҳар дархост аввал
    # порти асосиро месанҷад ва танҳо ҳангоми рад шудан ба порти иловагӣ мегузарад.
    server 127.0.0.1:${PRIMARY_PORT} max_fails=0;
    server 127.0.0.1:${SWAP_PORT} max_fails=0 backup;
}
CONF

changed=0
index=0
for site in "$NGINX_SITES_AVAILABLE"/*; do
  [[ -f "$site" ]] || continue
  if grep -q "proxy_pass http://127.0.0.1:${PRIMARY_PORT};" "$site"; then
    index=$((index + 1))
    cp "$site" "$BACKUP_DIR/site-$index"
    printf '%s' "$site" > "$BACKUP_DIR/site-$index.path"
    sed -i "s|proxy_pass http://127.0.0.1:${PRIMARY_PORT};|proxy_pass http://binosoz_app;|g" "$site"
    changed=1
  fi
done

if "$NGINX_BIN" -t ${NGINX_TEST_ARGS:-} 2>/dev/null; then
  rm -rf "$BACKUP_DIR"
  if [[ -n "${NGINX_RELOAD_CMD:-}" ]]; then
    bash -c "$NGINX_RELOAD_CMD"
  else
    systemctl reload nginx 2>/dev/null || service nginx reload 2>/dev/null || true
  fi
  if (( changed )); then echo "Nginx барои навсозии бе қатъ танзим шуд."; else echo "Nginx аллакай барои навсозии бе қатъ танзим шудааст."; fi
else
  restore
  rm -rf "$BACKUP_DIR"
  echo "Огоҳӣ: nginx танзими навро қабул накард, конфигуратсияи пешина баргардонида шуд."
  exit 1
fi
