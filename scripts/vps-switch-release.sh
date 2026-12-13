#!/usr/bin/env bash
# Binosoz.tj — версияи тайёри барномаро бе қатъи кори муштариён ба кор медарорад.
#
#   bash scripts/vps-switch-release.sh <папкаи версия>   # гузариш ба версияи нав
#   bash scripts/vps-switch-release.sh --adopt-current    # версияи ҷориро аз папкаи dist ҷудо мекунад
#
# Тартиб: версияи нав дар порти иловагӣ оғоз ва санҷида мешавад; баъд раванди
# асосӣ дархостҳои ҷориро ба охир расонда қатъ мешавад (nginx дар ин муддат ба
# порти иловагӣ мегузарад), аз версияи нав боз оғоз мешавад ва раванди иловагӣ
# хомӯш карда мешавад. Агар версияи нав оғоз нашавад, версияи пешина мемонад.
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/binosoz}"
RELEASES_DIR="${RELEASES_DIR:-$APP_DIR/releases.local}"
LIVE_FILE="${LIVE_FILE:-$APP_DIR/.live-release.local}"
PRIMARY_PORT="${PRIMARY_PORT:-3000}"
SWAP_PORT="${SWAP_PORT:-3001}"
APP_NAME="${APP_NAME:-binosoz}"
SWAP_NAME="${SWAP_NAME:-${APP_NAME}-swap}"
PM2_BIN="${PM2_BIN:-pm2}"
NGINX_SITES_ENABLED="${NGINX_SITES_ENABLED:-/etc/nginx/sites-enabled}"
HEALTH_PATH="${HEALTH_PATH:-/}"
HEALTH_TRIES="${HEALTH_TRIES:-60}"
KEEP_RELEASES="${KEEP_RELEASES:-3}"

server_entry() { [[ -f "$1/server/index.mjs" ]]; }

healthy() {
  curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$1$HEALTH_PATH" 2>/dev/null
}

wait_healthy() {
  local port="$1" i
  for ((i = 0; i < HEALTH_TRIES; i++)); do
    if healthy "$port"; then return 0; fi
    sleep 1
  done
  return 1
}

wait_port_free() {
  local port="$1" i
  for ((i = 0; i < 40; i++)); do
    if ! (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then return 0; fi
    sleep 0.5
  done
  return 1
}

start_app() {
  local name="$1" port="$2" release="$3" role="$4"
  "$PM2_BIN" delete "$name" >/dev/null 2>&1 || true
  BINOSOZ_PORT="$port" BINOSOZ_RELEASE_DIR="$release" BINOSOZ_ROLE="$role" \
    "$PM2_BIN" start "$APP_DIR/scripts/node-adapter.mjs" --name "$name" -f --update-env --kill-timeout 30000 >/dev/null
}

bridged() {
  # nginx танҳо баъди scripts/vps-nginx-upstream.sh метавонад ба порти иловагӣ гузарад.
  grep -Rqs "proxy_pass http://binosoz_app" "$NGINX_SITES_ENABLED" 2>/dev/null
}

prune_releases() {
  [[ -d "$RELEASES_DIR" ]] || return 0
  local live kept=0 dir
  live="$(cat "$LIVE_FILE" 2>/dev/null || true)"
  while IFS= read -r dir; do
    [[ -n "$dir" ]] || continue
    kept=$((kept + 1))
    if (( kept > KEEP_RELEASES )) && [[ "$dir" != "$live" ]]; then rm -rf "$dir"; fi
  done < <(ls -1dt "$RELEASES_DIR"/*/ 2>/dev/null | sed 's:/*$::')
}

switch_to() {
  local release="$1"
  if ! server_entry "$release"; then
    echo "Версия дар $release ёфт нашуд (server/index.mjs нест)." >&2
    return 1
  fi

  echo "    версияи нав дар порти $SWAP_PORT санҷида мешавад"
  start_app "$SWAP_NAME" "$SWAP_PORT" "$release" swap
  if ! wait_healthy "$SWAP_PORT"; then
    "$PM2_BIN" delete "$SWAP_NAME" >/dev/null 2>&1 || true
    echo "ХАТО: версияи нав оғоз нашуд. Версияи пешина кор мекунад, муштариён осеб надиданд." >&2
    echo "      Сабаб: $PM2_BIN logs $SWAP_NAME --lines 50" >&2
    return 1
  fi

  if bridged; then
    echo "    гузариш бе қатъ: nginx муваққатан ба порти $SWAP_PORT мегузарад"
  else
    echo "    ОГОҲӢ: nginx барои гузариши бе қатъ танзим нашудааст — якчанд сония танаффус мешавад."
    echo "           Барои ислоҳ: bash scripts/vps-nginx-upstream.sh"
  fi

  "$PM2_BIN" delete "$APP_NAME" >/dev/null 2>&1 || true
  wait_port_free "$PRIMARY_PORT" || true
  start_app "$APP_NAME" "$PRIMARY_PORT" "$release" primary
  if ! wait_healthy "$PRIMARY_PORT"; then
    echo "ХАТО: раванди асосӣ дар порти $PRIMARY_PORT оғоз нашуд." >&2
    if bridged; then echo "      Барнома ҳоло аз раванди иловагӣ ($SWAP_NAME) кор мекунад — онро хомӯш накунед." >&2; fi
    return 1
  fi

  printf '%s\n' "$release" > "$LIVE_FILE"
  if bridged; then
    # Дархостҳое, ки аллакай ба раванди иловагӣ рафтаанд, ба охир мерасанд.
    sleep 2
  fi
  "$PM2_BIN" delete "$SWAP_NAME" >/dev/null 2>&1 || true
  "$PM2_BIN" save >/dev/null 2>&1 || true
  prune_releases
  echo "    версияи фаъол: $release"
}

adopt_current() {
  local live built="" stamp target
  live="$(cat "$LIVE_FILE" 2>/dev/null || true)"
  if [[ -n "$live" ]] && server_entry "$live"; then return 0; fi
  if ! healthy "$PRIMARY_PORT"; then return 0; fi
  if server_entry "$APP_DIR/dist"; then built="$APP_DIR/dist"
  elif server_entry "$APP_DIR/.output"; then built="$APP_DIR/.output"
  else return 0; fi

  echo "==> Версияи ҷорӣ аз папкаи сохтан ҷудо карда мешавад (танҳо як бор)"
  stamp="$(date +%Y%m%d-%H%M%S)"
  target="$RELEASES_DIR/$stamp-current"
  mkdir -p "$target"
  cp -a "$built/." "$target/"
  switch_to "$target"
}

case "${1:-}" in
  --adopt-current) adopt_current ;;
  "") echo "Истифода: $0 <папкаи версия> | --adopt-current" >&2; exit 2 ;;
  *) switch_to "$(cd "$1" && pwd)" ;;
esac
