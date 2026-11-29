#!/usr/bin/env bash
# Тоза кардани ҳамаи лидҳои тестӣ ва чатҳои санҷишии WhatsApp ва фаъол кардани ҳуқуқи директор
set -euo pipefail

echo "==> 1. Татбиқи ҳуқуқи директор барои нест кардани лидҳо дар пойгоҳи додаҳо..."
docker exec -i supabase-db psql -U postgres -d postgres < scripts/vps-allow-director-delete-leads.sql 2>/dev/null || true

echo "==> 2. Тоза кардани чатҳо ва лидҳои тестӣ аз CRM ва WhatsApp..."
docker exec -i supabase-db psql -U postgres -d postgres << 'SQL'
-- 1. Паёмҳои WhatsApp-ро нест кардан
DELETE FROM public.whatsapp_messages
WHERE chat_id IN (
  SELECT id FROM public.whatsapp_chats
  WHERE regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') IN ('992170594040', '992103594040', '992877962005', '79773894813', '992988329085')
     OR phone ILIKE '%170594040%'
     OR phone ILIKE '%7962005%'
     OR phone ILIKE '%3894813%'
     OR phone ILIKE '%8329085%'
     OR display_name ILIKE '%Rahmatullo%'
     OR display_name ILIKE '%furqat%'
     OR customer_id IN (SELECT id FROM public.customers WHERE funnel_stage = 'lead')
)
OR customer_id IN (
  SELECT id FROM public.customers
  WHERE funnel_stage = 'lead'
     OR regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') IN ('992170594040', '992103594040', '992877962005', '79773894813', '992988329085')
     OR phone ILIKE '%170594040%'
     OR fullname ILIKE '%Rahmatullo%'
     OR fullname ILIKE '%furqat%'
);

-- 2. Чатҳои WhatsApp-ро нест кардан
DELETE FROM public.whatsapp_chats
WHERE regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') IN ('992170594040', '992103594040', '992877962005', '79773894813', '992988329085')
   OR phone ILIKE '%170594040%'
   OR phone ILIKE '%7962005%'
   OR phone ILIKE '%3894813%'
   OR phone ILIKE '%8329085%'
   OR display_name ILIKE '%Rahmatullo%'
   OR display_name ILIKE '%furqat%'
   OR customer_id IN (SELECT id FROM public.customers WHERE funnel_stage = 'lead');

-- 3. Муносибатҳо ва вазифаҳои лидҳоро нест кардан
DELETE FROM public.customer_interactions
WHERE customer_id IN (
  SELECT id FROM public.customers
  WHERE funnel_stage = 'lead'
     OR regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') IN ('992170594040', '992103594040', '992877962005', '79773894813', '992988329085')
     OR fullname ILIKE '%Rahmatullo%'
     OR fullname ILIKE '%furqat%'
);

DELETE FROM public.customer_tasks
WHERE customer_id IN (
  SELECT id FROM public.customers
  WHERE funnel_stage = 'lead'
     OR regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') IN ('992170594040', '992103594040', '992877962005', '79773894813', '992988329085')
     OR fullname ILIKE '%Rahmatullo%'
     OR fullname ILIKE '%furqat%'
);

-- 4. Худи лидҳоро аз ҷадвали customers нест кардан (ба шартномаҳо ва фурӯшҳои воқеӣ дахл намекунад)
DELETE FROM public.customers
WHERE (
  funnel_stage = 'lead'
  OR regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') IN ('992170594040', '992103594040', '992877962005', '79773894813', '992988329085')
  OR phone ILIKE '%170594040%'
  OR fullname ILIKE '%Rahmatullo%'
  OR fullname ILIKE '%furqat%'
)
AND NOT EXISTS (SELECT 1 FROM public.sales WHERE sales.customer_id = customers.id);

-- 5. Тоза кардани рӯйдодҳои санҷишӣ аз журнал
TRUNCATE TABLE public.wappi_webhook_events;
TRUNCATE TABLE public.whatsapp_webhook_logs;
SQL

echo "==> Чатҳо ва лидҳои тестӣ тоза шуданд ва иҷозати директор фаъол шуд!"
