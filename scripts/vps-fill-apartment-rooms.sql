-- Binosoz.tj: Пур кардани худкори шумораи ҳуҷраҳо (rooms) барои ҳамаи квартираҳое,
-- ки дар онҳо сутуни rooms холӣ (NULL ё 0) мебошад.
-- Мувофиқи меъёрҳои сохтмон ва масоҳати воқеӣ:
--  - Агар масоҳат >= 140 м² бошад -> 4-ҳуҷрагӣ
--  - Агар масоҳат >= 105 м² бошад -> 3-ҳуҷрагӣ
--  - Агар масоҳат >= 75 м²  бошад -> 2-ҳуҷрагӣ
--  - Агар масоҳат < 75 м²   бошад -> 1-ҳуҷрагӣ
DO $$
DECLARE
  v_updated int := 0;
BEGIN
  -- Танҳо квартираҳоеро нав мекунем, ки rooms-и онҳо сабт нашудааст (NULL ё 0)
  UPDATE public.apartments
  SET 
    rooms = CASE 
      WHEN COALESCE(area, 0) >= 140 THEN 4
      WHEN COALESCE(area, 0) >= 105 THEN 3
      WHEN COALESCE(area, 0) >= 75 THEN 2
      ELSE 1
    END,
    updated_at = now()
  WHERE rooms IS NULL OR rooms = 0;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RAISE NOTICE 'Шумораи ҳуҷраҳо барои % хонаҳо ба таври худкор сабт карда шуд.', v_updated;
END $$;
