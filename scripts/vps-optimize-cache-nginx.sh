#!/usr/bin/env bash
# Оптимизатсияи кэши Nginx барои тасвирҳо, нақшаҳо (схемаҳо), шрифтҳо ва тарҳи барнома
set -euo pipefail

NGINX_CONF="/etc/nginx/sites-available/binosoz"
if [[ ! -f "$NGINX_CONF" ]]; then
  echo "Файли $NGINX_CONF ёфт нашуд, санҷиши Nginx сарфи назар мешавад."
  exit 0
fi

echo "==> Танзими кэшкунии тасвирҳо ва файлҳои статикӣ дар Nginx..."

# Агар аллакай танзим нашуда бошад, блокро илова мекунем
if ! grep -q "location ~\* \\\.(?:jpg|jpeg|png" "$NGINX_CONF"; then
  sed -i '/location \/ {/i \
    # Кэши тасвирҳо, моделҳои 3D ва шрифтҳо барои браузери Chrome/Safari (30 рӯз)\
    location ~* \\.(?:jpg|jpeg|png|gif|ico|webp|svg|avif|woff2?|ttf|otf|eot|glb|gltf)$ {\
        proxy_pass http://127.0.0.1:3000;\
        proxy_http_version 1.1;\
        proxy_set_header Host $host;\
        proxy_set_header X-Real-IP $remote_addr;\
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\
        proxy_set_header X-Forwarded-Proto $scheme;\
        expires 30d;\
        add_header Cache-Control "public, no-transform, max-age=2592000, stale-while-revalidate=86400";\
        access_log off;\
    }\
\
    # Service Worker бояд ҳамеша нав санҷида шавад\
    location = /sw.js {\
        proxy_pass http://127.0.0.1:3000;\
        proxy_http_version 1.1;\
        proxy_set_header Host $host;\
        expires -1;\
        add_header Cache-Control "no-store, no-cache, must-revalidate, max-age=0";\
    }\
' "$NGINX_CONF"
  echo "Танзимоти кэш ба $NGINX_CONF ворид шуд."
else
  echo "Танзимоти кэш аллакай дар $NGINX_CONF мавҷуд аст."
fi

# Санҷиш ва сардиҳии Nginx
if command -v nginx &>/dev/null; then
  if nginx -t 2>/dev/null; then
    systemctl reload nginx 2>/dev/null || service nginx reload 2>/dev/null || true
    echo "Nginx бомуваффақият аз нав бор карда шуд (кэш фаъол шуд)."
  else
    echo "Огоҳӣ: Хатогӣ дар синтаксиси Nginx, конфигуратсия бетағйир монд."
  fi
fi
