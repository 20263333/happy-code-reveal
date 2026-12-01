#!/usr/bin/env bash
# ==============================================================================
# Binosoz.tj — Танзими шумораи ҳуҷраҳо (1-ҳуҷрагӣ ва 2-ҳуҷрагӣ) аз ошёнаи 3 то 16
# барои ширкати «Юсуф Бунёдкор» мувофиқи нақшаи ошёна (13 хона дар ҳар ошёна).
# ==============================================================================
set -euo pipefail

COMPANY_ID="16bf3148-b2a1-4fcd-99af-7feb7b3629f3"
TARGET_BLOCK="${1:-}"

echo "======================================================================"
echo "    Binosoz.tj: Танзими ҳуҷраҳо барои «Юсуф Бунёдкор» (Ошёнаҳои 3-16)"
echo "======================================================================"

if ! docker ps --format '{{.Names}}' | grep -q "^supabase-db$"; then
  echo "[-] Хато: Контейнери 'supabase-db' дар ин сервер кор намекунад!"
  exit 1
fi

DB_EXEC="docker exec -i supabase-db psql -U postgres -d postgres"

echo ""
echo "1. ЛОИҲАҲО ВА БЛОКҲОИ ШИРКАТИ «ЮСУФ БУНЁДКОР»:"
echo "----------------------------------------------------------------------"
$DB_EXEC -c "
SELECT 
  p.id AS project_id, 
  p.name AS project_name, 
  p.parent_id,
  (SELECT COUNT(*) FROM public.floors f WHERE f.project_id = p.id) AS total_floors,
  (SELECT COUNT(*) FROM public.apartments a WHERE a.project_id = p.id) AS total_apartments
FROM public.projects p
WHERE p.company_id = '$COMPANY_ID'
   OR p.name ILIKE '%Юсуф%'
ORDER BY p.parent_id NULLS FIRST, p.created_at ASC;
"

echo ""
echo "2. ТАТБИҚИ ШУМОРАИ ҲУҶРАҲО ДАР ОШЁНАҲОИ 3 ТО 16:"
echo "----------------------------------------------------------------------"

$DB_EXEC <<SQL
DO \$\$
DECLARE
  v_company_id uuid := '$COMPANY_ID'::uuid;
  v_target_block text := NULLIF('$TARGET_BLOCK', '');
  v_proj RECORD;
  v_floor RECORD;
  v_floor_id uuid;
  v_apt_count int;
  v_updated_count int := 0;
  v_created_count int := 0;
  v_floors_created int := 0;
  v_floor_num int;
  
  -- Маълумоти 13 хона аз рӯи нақша (1..13):
  -- №1: 2-ҳуҷрагӣ, 90.65 м²
  -- №2: 2-ҳуҷрагӣ, 82.51 м²
  -- №3: 1-ҳуҷрагӣ, 50.48 м²
  -- №4: 2-ҳуҷрагӣ, 80.29 м²
  -- №5: 1-ҳуҷрагӣ, 64.95 м²
  -- №6: 1-ҳуҷрагӣ, 50.30 м²
  -- №7: 2-ҳуҷрагӣ, 83.03 м²
  -- №8: 2-ҳуҷрагӣ, 90.65 м²
  -- №9: 1-ҳуҷрагӣ, 61.35 м²
  -- №10: 2-ҳуҷрагӣ, 80.72 м²
  -- №11: 1-ҳуҷрагӣ, 68.90 м²
  -- №12: 1-ҳуҷрагӣ, 50.12 м²
  -- №13: 1-ҳуҷрагӣ, 61.76 м²
  TYPE t_plan_item IS RECORD (rooms int, area numeric);
  v_plan_rooms int[] := ARRAY[2, 2, 1, 2, 1, 1, 2, 2, 1, 2, 1, 1, 1];
  v_plan_areas numeric[] := ARRAY[90.65, 82.51, 50.48, 80.29, 64.95, 50.30, 83.03, 90.65, 61.35, 80.72, 68.90, 50.12, 61.76];
  
  v_idx int;
  v_pos int;
  v_target_rooms int;
  v_target_area numeric;
  v_apt_rec RECORD;
BEGIN
  -- Барои ҳар як лоиҳа/блок (sub-project)
  FOR v_proj IN 
    SELECT p.id, p.name 
    FROM public.projects p
    WHERE (p.company_id = v_company_id OR p.name ILIKE '%Юсуф%')
      AND (v_target_block IS NULL OR p.id::text = v_target_block OR p.name ILIKE '%' || v_target_block || '%')
    ORDER BY p.parent_id NULLS LAST, p.created_at ASC
  LOOP
    RAISE NOTICE '>>> Коркарди лоиҳа/блок: "%" (ID: %)', v_proj.name, v_proj.id;

    -- Барои ҳар як ошёна аз 3 то 16
    FOR v_floor_num IN 3..16 LOOP
      -- Оё ошёна вуҷуд дорад?
      SELECT id INTO v_floor_id 
      FROM public.floors 
      WHERE project_id = v_proj.id AND floor_number = v_floor_num 
      LIMIT 1;

      IF v_floor_id IS NULL THEN
        -- Агар ошёна набошад, эҷод мекунем
        INSERT INTO public.floors (project_id, floor_number, status)
        VALUES (v_proj.id, v_floor_num, 'in_progress')
        RETURNING id INTO v_floor_id;
        v_floors_created := v_floors_created + 1;
      END IF;

      -- Санҷиши хонаҳои мавҷуда дар ин ошёна
      SELECT COUNT(*) INTO v_apt_count 
      FROM public.apartments 
      WHERE floor_id = v_floor_id;

      IF v_apt_count > 0 THEN
        -- Хонаҳо аллакай дар ин ошёна ҳастанд -> онҳоро нав мекунем
        v_pos := 1;
        FOR v_apt_rec IN
          SELECT a.id, a.apartment_number, a.area
          FROM public.apartments a
          WHERE a.floor_id = v_floor_id
          ORDER BY 
            CASE 
              WHEN a.apartment_number ~ '^[0-9]+$' THEN a.apartment_number::int 
              ELSE 999999 
            END,
            a.created_at ASC,
            a.id ASC
        LOOP
          -- Агар аз 13 зиёд бошад, давр мезанад
          v_idx := ((v_pos - 1) % 13) + 1;
          v_target_rooms := v_plan_rooms[v_idx];
          v_target_area := v_plan_areas[v_idx];

          -- Агар масоҳати аслии сабтшуда мавҷуд бошад ва наздик ба нақша бошад:
          IF v_apt_rec.area IS NOT NULL AND v_apt_rec.area >= 75 THEN
            v_target_rooms := 2;
          ELSIF v_apt_rec.area IS NOT NULL AND v_apt_rec.area > 0 AND v_apt_rec.area < 75 THEN
            v_target_rooms := 1;
          END IF;

          UPDATE public.apartments
          SET 
            rooms = v_target_rooms,
            area = CASE WHEN COALESCE(area, 0) = 0 THEN v_target_area ELSE area END,
            updated_at = now()
          WHERE id = v_apt_rec.id;

          v_updated_count := v_updated_count + 1;
          v_pos := v_pos + 1;
        END LOOP;
      ELSE
        -- Хонаҳо дар ин ошёна нестанд -> 13 хонаи навро эҷод мекунем
        FOR v_idx IN 1..13 LOOP
          v_target_rooms := v_plan_rooms[v_idx];
          v_target_area := v_plan_areas[v_idx];

          INSERT INTO public.apartments (
            project_id,
            floor_id,
            apartment_number,
            area,
            rooms,
            price,
            price_per_sqm,
            status,
            created_at,
            updated_at
          ) VALUES (
            v_proj.id,
            v_floor_id,
            v_floor_num || '-' || v_idx,
            v_target_area,
            v_target_rooms,
            0,
            0,
            'empty',
            now(),
            now()
          );

          v_created_count := v_created_count + 1;
        END LOOP;
      END IF;

    END LOOP;
  END LOOP;

  RAISE NOTICE 'ИТМОМ: Навсозӣ шуд: % хонаҳо, Нав эҷод шуд: % хонаҳо, Ошёнаҳои нав: %', 
    v_updated_count, v_created_count, v_floors_created;
END \$\$;
SQL

echo ""
echo "3. САНҶИШИ НАТИҶАИ ҲУҶРАҲО ВА ОШЁНАҲО:"
echo "----------------------------------------------------------------------"
$DB_EXEC -c "
SELECT 
  f.floor_number AS \"Ошёна\",
  COUNT(*) AS \"Шумораи хонаҳо\",
  COUNT(*) FILTER (WHERE a.rooms = 1) AS \"1-ҳуҷрагӣ\",
  COUNT(*) FILTER (WHERE a.rooms = 2) AS \"2-ҳуҷрагӣ\",
  COUNT(*) FILTER (WHERE a.rooms NOT IN (1, 2) OR a.rooms IS NULL) AS \"Дигар/Холӣ\",
  ROUND(AVG(a.area), 2) AS \"Миёна масоҳат (м²)\"
FROM public.apartments a
JOIN public.floors f ON f.id = a.floor_id
JOIN public.projects p ON p.id = a.project_id
WHERE (p.company_id = '$COMPANY_ID' OR p.name ILIKE '%Юсуф%')
  AND f.floor_number BETWEEN 3 AND 16
GROUP BY f.floor_number
ORDER BY f.floor_number ASC;
"

echo ""
echo "4. НАМУНАИ ХОНАҲОИ ОШЁНАИ 3:"
echo "----------------------------------------------------------------------"
$DB_EXEC -c "
SELECT 
  a.apartment_number AS \"Рақами хона\",
  f.floor_number AS \"Ошёна\",
  a.rooms || '-ҳуҷрагӣ' AS \"Ҳуҷраҳо\",
  a.area || ' м²' AS \"Масоҳат\",
  a.status AS \"Ҳолат\"
FROM public.apartments a
JOIN public.floors f ON f.id = a.floor_id
JOIN public.projects p ON p.id = a.project_id
WHERE (p.company_id = '$COMPANY_ID' OR p.name ILIKE '%Юсуф%')
  AND f.floor_number = 3
ORDER BY 
  CASE 
    WHEN a.apartment_number ~ '^[0-9]+$' THEN a.apartment_number::int 
    ELSE 999999 
  END,
  a.apartment_number ASC
LIMIT 15;
"

echo ""
echo "======================================================================"
echo "[ТАЙЁР] Ҳамаи хонаҳо аз ошёнаи 3 то 16 бомуваффақият ворид карда шуданд!"
echo "======================================================================"
