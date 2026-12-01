#!/usr/bin/env bash
# Ислоҳи фурӯшҳои 100% нақдӣ ва триггери автоматикии пардохт дар VPS
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
SQL_FILE="$DIR/vps-fix-full-payment-sales.sql"

if [ ! -f "$SQL_FILE" ]; then
  echo "Файли SQL ёфт нашуд: $SQL_FILE"
  exit 1
fi

echo "==> Иҷрои ислоҳи фурӯшҳои 100% ва фаъолсозии триггери пардохт..."

docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < "$SQL_FILE" \
  || docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U postgres -d postgres < "$SQL_FILE"

echo "==> Муваффақият: Ҳамаи фурӯшҳои 100% (аз ҷумла ШОЙМАРДОНЗОДА РАҲМАТУЛЛО АВАЗХОН) ба 100% табдил ёфтанд ва бақия 0 шуд."
