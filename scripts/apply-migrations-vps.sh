#!/usr/bin/env bash
# Сохтор ва сиёсатҳои дастрасии базаи VPS-ро бо базаи асосӣ ҳамоҳанг мекунад.
# Бехатар аст — маълумотро нест намекунад.
set -uo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
LOG="/root/cloud-migration/schema-sync.log"
mkdir -p /root/cloud-migration
: > "$LOG"

run_sql() {
  docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=0 -U supabase_admin -d postgres < "$1" >> "$LOG" 2>&1 \
    || docker exec -i supabase-db psql -v ON_ERROR_STOP=0 -U postgres -d postgres < "$1" >> "$LOG" 2>&1
}

# Сиёсатҳо якҷоя (дар як амал) иваз мешаванд, то дар лаҳзаи навсозӣ ягон ҷадвал
# бе сиёсат намонад ва муштарӣ маълумоти холӣ набинад. Агар ин натавонад,
# тартиби пешина (дастур ба дастур) иҷро мешавад.
run_sql_atomic() {
  if docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 --single-transaction -U supabase_admin -d postgres < "$1" >> "$LOG" 2>&1; then
    return 0
  fi
  echo "    (якҷоя татбиқ нашуд — дастур ба дастур иҷро мешавад; ниг. $LOG)"
  run_sql "$1"
}

echo "==> 1/5 Ҳамоҳангсозии сохтори база"
run_sql "$DIR/vps-schema-sync.sql"

echo "==> 2/5 Ҳамоҳангсозии сиёсатҳои дастрасӣ (RLS)"
run_sql_atomic "$DIR/vps-policies-sync.sql"

echo "==> 3/5 Ҳамоҳангсозии захирагоҳи файлҳо (buckets)"
run_sql "$DIR/vps-storage-sync.sql"

echo "==> 3.1/5 Ислоҳи RLS ва калидҳои contract_templates"
run_sql "$DIR/vps-fix-contracts-rls.sql"
echo "==> 3.2/5 Ислоҳи калидҳои project_staff"
run_sql "$DIR/vps-fix-staff.sql"
echo "==> Интихоби овози салом барои корманд"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres --single-transaction < "$DIR/vps-welcome-gender-sync.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Интихоби овози корманд омода нашуд. Ниг. $LOG"
  exit 1
fi
echo "==> 3.3/5 Сутуни scheme_pins барои схемаи интерактивии ошёна"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres --single-transaction < "$DIR/vps-fix-kiosk-scheme.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Ҷойгиршавии рақамҳои хонаҳо барои сабт омода нашуд. Ниг. $LOG"
  exit 1
fi
echo "==> 3.4/5 Сутунҳои тарзи пардохт ва бонк барои хароҷот"
run_sql "$DIR/vps-add-expense-payment-method.sql"
echo "==> 3.5/5 Сутунҳои шаблони чек ва чеки расход"
run_sql "$DIR/vps-add-expense-receipt-template.sql"
echo "==> 3.6/5 Бартер ва шартномаҳои қатъшуда"
run_sql "$DIR/vps-add-barter-and-cancelled-contracts.sql"
echo "==> 3.7/5 Қурби собити доллар ва тегҳои нав"
run_sql "$DIR/vps-add-fixed-usd-rate.sql" 
echo "==> 3.8/5 Рақами автоматикии шартномаҳо ва пур кардани фурӯшҳои пешина"
run_sql "$DIR/vps-fix-sale-numbers.sql"
echo "==> 3.9/5 Ислоҳи фурӯшҳои 100% ва триггери автоматикии пардохт"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < "$DIR/vps-payment-schedule-sync.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Санаи пардохти рассрочка илова нашуд."
  exit 1
fi
run_sql "$DIR/vps-fix-full-payment-sales.sql"

echo "==> 4/5 Барқарор кардани кредити сканери паспорт"
# Fail loudly: skipping a failed RPC repair would leave OCR unusable.
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < "$DIR/vps-scan-credit-sync.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Кредити сканер барқарор нашуд. Хатогиҳо:"
  grep -i '^ERROR' "$LOG" | tail -10
  exit 1
fi


echo "==> 5/5 Дастрасии ёрдамчии AI ва тасдиқи тағйирот"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < "$DIR/vps-ai-assistant-sync.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Ёрдамчии AI ҳамоҳанг нашуд."
  grep -i '^ERROR' "$LOG" | tail -10
  exit 1
fi

echo "==> Барқарор кардани қабули WhatsApp ва CRM"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < "$DIR/vps-wappi-crm-sync.sql" >> "$LOG" 2>&1; then
  echo "ERROR: WhatsApp ва CRM ҳамоҳанг нашуд."
  grep -i '^ERROR' "$LOG" | tail -10
  exit 1
fi

echo "==> Илова кардани шаблони Word-и чек"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < "$DIR/vps-receipt-template-sync.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Шаблони чек ҳамоҳанг нашуд."
  exit 1
fi

echo "==> Танзимоти ботҳои Telegram, кортҳои бонк ва тақсимоти хазина"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < "$DIR/vps-add-telegram-bots-and-funding.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Танзимоти ботҳои Telegram ва хазина татбиқ нашуд."
  exit 1
fi
echo "==> Пур кардани худкори шумораи ҳуҷраҳо (rooms) барои хонаҳои холӣ"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < "$DIR/vps-fill-apartment-rooms.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Пур кардани rooms татбиқ нашуд."
  exit 1
fi

echo "==> Маҳдуд кардани содироти пурраи база ба сервер"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < "$DIR/vps-export-security-sync.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Иҷозатҳои содироти база маҳдуд нашуданд."
  exit 1
fi

echo "==> Ҳифзи нусхабардорӣ ва барқароркунии маълумот"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres --single-transaction < "$DIR/vps-backup-security-sync.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Амалҳои нусхабардорӣ ва барқароркунӣ ҳамоҳанг нашуданд."
  exit 1
fi

echo "==> Озод кардани хона ва рақам баъди қатъи шартнома ё ҳазфи муштарӣ"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres --single-transaction < "$DIR/vps-cancelled-contracts-archive-sync.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Бойгонии шартномаҳои қатъшуда татбиқ нашуд."
  exit 1
fi
# Run after legacy numbering scripts, which otherwise replace the free-number rule.
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres --single-transaction < "$DIR/vps-sale-lifecycle-sync.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Озодкунии хона ва рақами шартнома татбиқ нашуд."
  exit 1
fi

echo "==> Маҳкам кардани дастрасӣ: амалҳои база, хазина ва майдонҳои обуна"
echo "==> Корти пурраи блок: қисмҳо, накладнойҳо ва ҳисобҳои ошёнаҳо"
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres --single-transaction < "$DIR/vps-construction-block-sync.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Корти блок ҳамоҳанг нашуд."
  exit 1
fi
# Must stay the LAST step: the earlier sync scripts re-grant every public function to signed-in users.
if ! docker exec -i --user root supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres --single-transaction < "$DIR/vps-security-hardening.sql" >> "$LOG" 2>&1; then
  echo "ERROR: Ислоҳи бехатарии база татбиқ нашуд."
  grep -i '^ERROR' "$LOG" | tail -10
  exit 1
fi

echo "==> Хатогиҳо (агар бошанд):"
grep -i '^ERROR' "$LOG" | sort | uniq -c | sort -rn | head -25
echo "==> Тайёр. Лог: $LOG"
