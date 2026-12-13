#!/usr/bin/env bash
# Binosoz.tj — deploy the app on the VPS (run as root on 31.97.37.138)
set -euo pipefail

APP_DIR="/var/www/binosoz"
APP_PORT="3000"
ENV_FILE="/root/binosoz.env"

echo "==> 1/5 Ensure app directory exists"
mkdir -p "$APP_DIR"

echo "==> 2/5 Load environment"
if [[ -f "$ENV_FILE" ]]; then
  set -a
  source "$ENV_FILE"
  set +a
fi
if [[ -f "$APP_DIR/.env" ]]; then
  # Load only Gemini/AI variables if defined in local .env to prevent overwriting Supabase keys
  while IFS='=' read -r key val || [[ -n "$key" ]]; do
    key="$(echo "$key" | sed -e "s/^export //" -e "s/^[[:space:]]*//" -e "s/[[:space:]]*$//")"
    val="$(echo "$val" | sed -e "s/^[[:space:]]*//" -e "s/[[:space:]]*$//" -e "s/^['\"]//" -e "s/['\"]$//")"
    if [[ "$key" == "GEMINI_API_KEY" || "$key" == "AI_PROVIDER" || "$key" == "GEMINI_OCR_MODEL" ]]; then
      export "$key"="$val"
    fi
  done < "$APP_DIR/.env" 2>/dev/null || true
fi

if [[ -z "${LOVABLE_API_KEY:-}" && -z "${LOVABLE_AI_GATEWAY_KEY:-}" && -z "${OPENAI_API_KEY:-}" && -z "${GEMINI_API_KEY:-}" && -z "${GOOGLE_API_KEY:-}" ]]; then
  echo "WARNING: AI scanner is not configured. LOVABLE_API_KEY and OPENAI_API_KEY are empty in $ENV_FILE."
  echo "         Passport and warehouse scanning will not work until an AI key is configured."
fi

# The Sales Partner receiver has stable built-in defaults. Export them for PM2
# when the VPS env file still contains empty values, so background sync starts
# immediately after deployment without a Super Admin settings screen.
export SALES_PARTNER_WEBHOOK_URL="${SALES_PARTNER_WEBHOOK_URL:-https://fz.binosoz.tj/api/public/platform-sales-webhook}"
# The shared key is never written in the code: it must come from $ENV_FILE (or Super Admin settings).
if [[ -z "${SALES_PARTNER_WEBHOOK_SECRET:-}" ]]; then
  echo "WARNING: SALES_PARTNER_WEBHOOK_SECRET is empty in $ENV_FILE."
  echo "         Sales Partner synchronisation stays off until the same key is set here and in the second app."
fi

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ "$REPO_DIR" != "$APP_DIR" && -f "$REPO_DIR/package.json" ]]; then
  echo "==> Syncing code from $REPO_DIR to $APP_DIR"
  if command -v rsync &>/dev/null; then
    rsync -av --exclude=".git" --exclude="node_modules" --exclude=".env" --exclude="dist" "$REPO_DIR/" "$APP_DIR/"
  else
    cp -r "$REPO_DIR"/* "$APP_DIR"/ 2>/dev/null || true
  fi
fi

echo "==> 3/5 Install dependencies"
cd "$APP_DIR"
export PATH="$HOME/.bun/bin:$PATH"
bun install --frozen-lockfile
if [[ -f "$APP_DIR/scripts/apply-migrations-vps.sh" ]]; then
  echo "==> Татбиқи мигратсияҳои нав ва навсозии сохтори база"
  bash "$APP_DIR/scripts/apply-migrations-vps.sh" || true
fi

echo "==> 4/5 Build for VPS"
# Make sure swap exists so the bundler does not run out of memory on 8 GB VPS
if ! swapon --show | grep -q .; then
  echo "    (creating 4G swapfile)"
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Версияи фаъол ҳангоми сохтан бетағйир мемонад: аввал nginx барои гузариши бе
# қатъ танзим мешавад, баъд версияи ҷорӣ аз папкаи dist ҷудо карда мешавад.
if [[ -f "$APP_DIR/scripts/vps-nginx-gzip.sh" ]]; then
  echo "==> Фишурда фиристодани файлҳои барнома (суръати кушодашавӣ)"
  bash "$APP_DIR/scripts/vps-nginx-gzip.sh" || true
fi
if [[ -f "$APP_DIR/scripts/vps-optimize-cache-nginx.sh" ]]; then
  echo "==> Танзими кэши тасвирҳо дар Nginx"
  bash "$APP_DIR/scripts/vps-optimize-cache-nginx.sh" || true
fi
echo "==> Танзими Nginx барои навсозии бе қатъ"
bash "$APP_DIR/scripts/vps-nginx-upstream.sh" || true
bash "$APP_DIR/scripts/vps-switch-release.sh" --adopt-current || true

rm -rf dist .output .wrangler
export NODE_OPTIONS="--max-old-space-size=6144"
bun run build:vps

if [[ -f "$APP_DIR/dist/server/index.mjs" ]]; then BUILT="$APP_DIR/dist"
elif [[ -f "$APP_DIR/.output/server/index.mjs" ]]; then BUILT="$APP_DIR/.output"
else
  echo "ХАТО: сохтан натиҷа надод. Версияи пешина кор мекунад."
  exit 1
fi

RELEASES_DIR="$APP_DIR/releases.local"
LIVE_FILE="$APP_DIR/.live-release.local"
RELEASE="$RELEASES_DIR/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$RELEASE"
cp -a "$BUILT/." "$RELEASE/"

# Саҳифаҳое, ки пеш аз навсозӣ кушода шудаанд, файлҳои версияи пешинаро мепурсанд:
# онҳо 14 рӯз дар версияи нав нигоҳ дошта мешаванд, то саҳифа хато надиҳад.
PREVIOUS="$(cat "$LIVE_FILE" 2>/dev/null || true)"
if [[ -n "$PREVIOUS" && -d "$PREVIOUS" ]]; then
  for sub in client/assets public/assets; do
    if [[ -d "$PREVIOUS/$sub" && -d "$RELEASE/$sub" ]]; then
      (cd "$PREVIOUS/$sub" && find . -type f -mtime -14 -exec cp -an --parents {} "$RELEASE/$sub/" \;) || true
    fi
  done
fi

echo "==> 5/5 Гузариш ба версияи нав бе қатъи кор"
bash "$APP_DIR/scripts/vps-switch-release.sh" "$RELEASE"

if [[ -f "$APP_DIR/scripts/vps-sheets-cron.sh" ]]; then
  echo "==> Навсозии шабонаи Google Sheets"
  bash "$APP_DIR/scripts/vps-sheets-cron.sh" || true
fi

echo ""
echo "================================================="
echo " App deployed."
echo " Local:    http://127.0.0.1:${APP_PORT}"
echo " Public:   https://binosoz.tj"
echo " Sync:     Sales Partner every 3 seconds"
echo " PM2:      pm2 status"
echo " Logs:     pm2 logs binosoz"
echo "================================================="
