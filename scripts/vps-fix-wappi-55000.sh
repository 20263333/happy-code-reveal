#!/usr/bin/env bash
# Ислоҳи хатогии 55000 (REPLICA IDENTITY) ва барқароркунии фаврии ҳамаи паёмҳо/лидҳои Wappi
set -euo pipefail

echo "==> 1/3 Ислоҳи калидҳои асосӣ (Primary Keys) ва REPLICA IDENTITY FULL"
docker exec -i supabase-db psql -U postgres -d postgres << 'SQL'
DO $$ BEGIN ALTER TABLE public.whatsapp_chats ADD CONSTRAINT whatsapp_chats_pkey PRIMARY KEY (id); EXCEPTION WHEN duplicate_object THEN NULL; WHEN others THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE public.whatsapp_messages ADD CONSTRAINT whatsapp_messages_pkey PRIMARY KEY (id); EXCEPTION WHEN duplicate_object THEN NULL; WHEN others THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE public.sales_team_members ADD CONSTRAINT sales_team_members_pkey PRIMARY KEY (id); EXCEPTION WHEN duplicate_object THEN NULL; WHEN others THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE public.whatsapp_accounts ADD CONSTRAINT whatsapp_accounts_pkey PRIMARY KEY (id); EXCEPTION WHEN duplicate_object THEN NULL; WHEN others THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE public.customers ADD CONSTRAINT customers_pkey PRIMARY KEY (id); EXCEPTION WHEN duplicate_object THEN NULL; WHEN others THEN NULL; END $$;

ALTER TABLE public.whatsapp_chats REPLICA IDENTITY FULL;
ALTER TABLE public.whatsapp_messages REPLICA IDENTITY FULL;
ALTER TABLE public.sales_team_members REPLICA IDENTITY FULL;
ALTER TABLE public.customers REPLICA IDENTITY FULL;
SQL

echo "==> 2/3 Навсозии функсияи қабули паёмҳо (process_wappi_event)"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
docker exec -i supabase-db psql -U postgres -d postgres < "$DIR/vps-wappi-crm-sync.sql"

echo "==> 3/3 Бозгардонӣ ва коркарди паёмҳои наомада (recover_wappi_events)"
docker exec -i supabase-db psql -U postgres -d postgres -c "SELECT public.recover_wappi_events(100) AS recovered_events;"

echo ""
echo "==> Натиҷаи коркарди 15 паёми охирин дар пойгоҳи додаҳо:"
docker exec -i supabase-db psql -U postgres -d postgres -c "
SELECT to_char(received_at,'YYYY-MM-DD HH24:MI:SS') AS received_at,
       processed_at IS NOT NULL AS processed,
       coalesce(processing_error,'') AS error,
       normalized_event->>'kind' AS kind,
       right(regexp_replace(coalesce(normalized_event->>'phone',''), '[^0-9]', '', 'g'), 4) AS phone_last4
FROM public.wappi_webhook_events
ORDER BY received_at DESC
LIMIT 15;
"
