#!/usr/bin/env bash
# ==============================================================================
# Binosoz.tj — Барқарорсозӣ ва фаъолсозии пурраи ширкати «Юсуф Бунёдкор»
# ==============================================================================
set -euo pipefail

TARGET_EMAIL="${1:-directoryusuf@gmail.com}"
ADMIN_EMAIL="${2:-aliali18122002@gmail.com}"

echo "======================================================================"
echo "    Binosoz.tj: Барқарорсозии ширкати «Юсуф Бунёдкор» ва додаҳо"
echo "======================================================================"

if ! docker ps --format '{{.Names}}' | grep -q "^supabase-db$"; then
  echo "[-] Хато: Контейнери 'supabase-db' кор намекунад!"
  exit 1
fi

DB_EXEC="docker exec -i supabase-db psql -U postgres -d postgres"

echo ""
echo "1. ҲОЛАТИ ҲОЗИРАИ ШИРКАТҲО ДАР БАЗА:"
echo "----------------------------------------------------------------------"
$DB_EXEC -c "
SELECT 
  id, 
  name, 
  status, 
  COALESCE(is_demo, false) AS is_demo, 
  owner_user_id, 
  subscription_expires_at, 
  created_at
FROM public.companies
ORDER BY created_at DESC;
" || true

echo ""
echo "2. БАРҚАРОРСОЗӢ ВА ФАЪОЛСОЗИИ ШИРКАТИ «ЮСУФ БУНЁДКОР»:"
echo "----------------------------------------------------------------------"

$DB_EXEC <<SQL
DO \$\$
DECLARE
  v_company_id uuid := '16bf3148-b2a1-4fcd-99af-7feb7b3629f3'::uuid;
  v_alt_cid1 uuid := '16bf3148-b2c2-426f-99af-7feb7b3629f3'::uuid;
  v_alt_cid2 uuid := '16bf3148-b2c2-4265-837f-12cd7b6e9d57'::uuid;
  v_tariff_id uuid := NULL;
  v_user_id uuid := NULL;
  v_admin_id uuid := NULL;
BEGIN
  -- 1. Тарифи фаъол (Премиум)
  SELECT id INTO v_tariff_id FROM public.tariffs WHERE is_active = true LIMIT 1;
  IF v_tariff_id IS NULL THEN
    INSERT INTO public.tariffs (name, price, currency, duration_days, is_active, max_projects, max_staff, max_blocks)
    VALUES ('Премиум', 0, 'TJS', 3650, true, 100, 100, 500)
    RETURNING id INTO v_tariff_id;
  END IF;

  -- 2. Эҷод ё навсозии ширкат бо ID-и асосӣ
  INSERT INTO public.companies (
    id, name, status, is_demo, subscription_tariff_id, subscription_expires_at,
    max_projects, max_staff, max_blocks, created_at, updated_at
  ) VALUES (
    v_company_id, 'Юсуф Бунёдкор', 'active', false, v_tariff_id, now() + interval '5 years',
    100, 100, 500, now(), now()
  ) ON CONFLICT (id) DO UPDATE SET
    name = 'Юсуф Бунёдкор',
    status = 'active',
    is_demo = false,
    subscription_tariff_id = COALESCE(public.companies.subscription_tariff_id, v_tariff_id),
    subscription_expires_at = now() + interval '5 years',
    max_projects = GREATEST(COALESCE(public.companies.max_projects, 0), 100),
    max_staff = GREATEST(COALESCE(public.companies.max_staff, 0), 100),
    max_blocks = GREATEST(COALESCE(public.companies.max_blocks, 0), 500),
    updated_at = now();

  -- Агар сабти дигаре бо ин ном бошад, онро ҳам фаъол мекунем
  UPDATE public.companies
  SET 
    status = 'active',
    is_demo = false,
    subscription_expires_at = now() + interval '5 years',
    updated_at = now()
  WHERE (name ILIKE '%Юсуф%' OR name ILIKE '%Бунёдкор%');

  RAISE NOTICE 'Ширкати «Юсуф Бунёдкор» бо ID=% фаъол ва барқарор карда шуд.', v_company_id;

  -- 3. Пайвасти тамоми лоиҳаҳо (projects) ба ширкат
  UPDATE public.projects 
  SET company_id = v_company_id 
  WHERE company_id IN (v_company_id, v_alt_cid1, v_alt_cid2)
     OR name ILIKE '%Юсуф%' 
     OR name ILIKE '%Блок%';

  -- 4. Пайвасти фурӯшҳо (sales)
  UPDATE public.sales
  SET company_id = v_company_id
  WHERE company_id IN (v_company_id, v_alt_cid1, v_alt_cid2)
     OR project_id IN (SELECT id FROM public.projects WHERE company_id = v_company_id);

  -- 5. Пайвасти муштариён (customers)
  UPDATE public.customers
  SET company_id = v_company_id
  WHERE company_id IN (v_company_id, v_alt_cid1, v_alt_cid2)
     OR id IN (
       SELECT DISTINCT customer_id FROM public.sales 
       WHERE company_id = v_company_id AND customer_id IS NOT NULL
     );

  -- 6. Пайвасти хароҷотҳо (expenses) - танҳо агар сутуни company_id дар ҷадвал бошад
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'expenses' AND column_name = 'company_id'
  ) THEN
    EXECUTE 'UPDATE public.expenses SET company_id = $1 WHERE company_id IN ($1, $2, $3) OR project_id IN (SELECT id FROM public.projects WHERE company_id = $1)'
    USING v_company_id, v_alt_cid1, v_alt_cid2;
  END IF;

  -- 7. Пайвасти кормандон ва дастаи фурӯш (агар ҷадвал бошад)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'sales_team_members') THEN
    UPDATE public.sales_team_members
    SET company_id = v_company_id
    WHERE company_id IN (v_company_id, v_alt_cid1, v_alt_cid2);
  END IF;

  -- 8. Пайвасти соҳиби ширкат (owner)
  SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = lower('$TARGET_EMAIL') LIMIT 1;
  IF v_user_id IS NOT NULL THEN
    UPDATE public.companies SET owner_user_id = v_user_id WHERE id = v_company_id;

    -- Дар profiles майдони role вуҷуд надорад, нақшҳо дар user_roles нигоҳ дошта мешаванд
    INSERT INTO public.profiles (id, company_id, updated_at)
    VALUES (v_user_id, v_company_id, now())
    ON CONFLICT (id) DO UPDATE 
    SET company_id = v_company_id, updated_at = now();

    -- Нақши owner дар user_roles
    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_user_id, 'owner')
    ON CONFLICT (user_id, role) DO NOTHING;

    UPDATE auth.users 
    SET email_confirmed_at = COALESCE(email_confirmed_at, now())
    WHERE id = v_user_id;

    RAISE NOTICE 'Корбар % (%) соҳиби ширкати «Юсуф Бунёдкор» таъин шуд.', '$TARGET_EMAIL', v_user_id;
  ELSE
    RAISE NOTICE 'Огоҳӣ: Корбар бо эмейли % дар auth.users ёфт нашуд. Танҳо ширкат фаъол шуд.', '$TARGET_EMAIL';
  END IF;

  -- 9. Танзими ҳуқуқи Super Admin (platform_admins)
  SELECT id INTO v_admin_id FROM auth.users WHERE lower(email) = lower('$ADMIN_EMAIL') LIMIT 1;
  IF v_admin_id IS NOT NULL THEN
    INSERT INTO public.platform_admins (user_id)
    VALUES (v_admin_id)
    ON CONFLICT (user_id) DO NOTHING;

    RAISE NOTICE 'Администратор % (%) ба platform_admins пайваст карда шуд.', '$ADMIN_EMAIL', v_admin_id;
  END IF;

END \$\$;
SQL

echo ""
echo "3. РӮЙХАТИ ШИРКАТҲО БАЪДИ БАРҚАРОРСОЗӢ:"
echo "----------------------------------------------------------------------"
$DB_EXEC -c "
SELECT 
  c.id, 
  c.name, 
  c.status, 
  COALESCE(c.is_demo, false) AS is_demo, 
  u.email AS owner_email,
  (SELECT COUNT(*) FROM public.projects p WHERE p.company_id = c.id) AS projects_count,
  c.subscription_expires_at
FROM public.companies c
LEFT JOIN auth.users u ON u.id = c.owner_user_id
WHERE c.name ILIKE '%Юсуф%' OR c.id = '16bf3148-b2a1-4fcd-99af-7feb7b3629f3';
"

echo ""
echo "4. ЛОИҲАҲО, БЛОКҲО ВА КВАРТИРАҲОИ ШИРКАТИ «ЮСУФ БУНЁДКОР»:"
echo "----------------------------------------------------------------------"
$DB_EXEC -c "
SELECT 
  p.id AS project_id, 
  p.name AS project_name, 
  c.name AS company_name, 
  (SELECT COUNT(*) FROM public.apartments a WHERE a.project_id = p.id) AS apartments_count,
  (SELECT COUNT(*) FROM public.sales s WHERE s.project_id = p.id) AS sales_count
FROM public.projects p
JOIN public.companies c ON c.id = p.company_id
WHERE c.id = '16bf3148-b2a1-4fcd-99af-7feb7b3629f3'
ORDER BY p.created_at DESC;
"

echo ""
echo "5. МУШТАРИЁНИ ПАЙВАСТШУДА:"
echo "----------------------------------------------------------------------"
$DB_EXEC -c "
SELECT COUNT(*) AS total_customers 
FROM public.customers 
WHERE company_id = '16bf3148-b2a1-4fcd-99af-7feb7b3629f3';
"

echo ""
echo "======================================================================"
echo "[ТАЙЁР] Ширкати «Юсуф Бунёдкор» бо тамоми лоиҳаҳо, блокҳо, хонаҳо ва муштариён барқарор ва фаъол шуд!"
echo "======================================================================"
