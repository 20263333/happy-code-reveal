-- Binosoz.tj: Пур кардани худкори шумораи ҳуҷраҳо (rooms) барои ҳамаи квартираҳое,
-- ки дар онҳо сутуни rooms холӣ (NULL ё 0) мебошад.
DO $$
DECLARE
  v_updated int := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'apartments'
  ) THEN
    RETURN;
  END IF;

  -- Агар сутуни rooms вуҷуд надошта бошад, онро илова мекунем
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'apartments' AND column_name = 'rooms'
  ) THEN
    ALTER TABLE public.apartments ADD COLUMN rooms integer;
  END IF;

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
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Fill apartment rooms notice: %', SQLERRM;
END $$;
