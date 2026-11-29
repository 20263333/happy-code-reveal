#!/usr/bin/env bash
# Тоза кардани ҳамаи лидҳои тестӣ ва чатҳои санҷишии WhatsApp
set -euo pipefail

echo "==> Тоза кардани лидҳои тестӣ аз CRM ва WhatsApp..."
docker exec -i supabase-db psql -U postgres -d postgres << 'SQL'
-- 1. Паёмҳои WhatsApp-ро нест кардан
DELETE FROM public.whatsapp_messages
WHERE customer_id IN (
  SELECT id FROM public.customers
  WHERE funnel_stage = 'lead'
)
OR chat_id IN (
  SELECT id FROM public.whatsapp_chats
  WHERE phone IN ('+79773894813', '+992877962005', '+992103594040', '+992988329085')
     OR customer_id IN (SELECT id FROM public.customers WHERE funnel_stage = 'lead')
);

-- 2. Чатҳои WhatsApp-ро нест кардан
DELETE FROM public.whatsapp_chats
WHERE phone IN ('+79773894813', '+992877962005', '+992103594040', '+992988329085')
   OR customer_id IN (SELECT id FROM public.customers WHERE funnel_stage = 'lead');

-- 3. Муносибатҳо ва вазифаҳои лидҳоро нест кардан
DELETE FROM public.customer_interactions
WHERE customer_id IN (SELECT id FROM public.customers WHERE funnel_stage = 'lead');

DELETE FROM public.customer_tasks
WHERE customer_id IN (SELECT id FROM public.customers WHERE funnel_stage = 'lead');

-- 4. Худи лидҳоро аз ҷадвали customers нест кардан (ба шартномаҳо ва фурӯшҳои воқеӣ дахл намекунад)
DELETE FROM public.customers
WHERE funnel_stage = 'lead'
  AND NOT EXISTS (SELECT 1 FROM public.sales WHERE sales.customer_id = customers.id);

-- 5. Тоза кардани рӯйдодҳои санҷишӣ аз журнал
TRUNCATE TABLE public.wappi_webhook_events;
TRUNCATE TABLE public.whatsapp_webhook_logs;
SQL

echo "==> Ҳамаи лидҳои тестӣ ва чатҳои WhatsApp бомуваффақият тоза карда шуданд!"
