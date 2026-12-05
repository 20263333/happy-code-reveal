-- Contract numbers are counted per block (project): every block starts from 1.
CREATE OR REPLACE FUNCTION public.assign_sale_number()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.company_id IS NULL THEN
    SELECT company_id INTO NEW.company_id FROM public.projects WHERE id = NEW.project_id;
  END IF;
  IF NEW.sale_number IS NULL OR NEW.sale_number <= 0 THEN
    SELECT candidate INTO NEW.sale_number
    FROM generate_series(1, (SELECT count(*)::integer + 1 FROM public.sales
      WHERE status <> 'cancelled' AND
        (CASE WHEN NEW.project_id IS NOT NULL THEN project_id = NEW.project_id ELSE company_id = NEW.company_id END))) candidate
    WHERE NOT EXISTS (SELECT 1 FROM public.sales s WHERE s.status <> 'cancelled'
      AND s.sale_number = candidate
      AND (CASE WHEN NEW.project_id IS NOT NULL THEN s.project_id = NEW.project_id ELSE s.company_id = NEW.company_id END))
    ORDER BY candidate LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION public.trg_auto_sale_number()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.company_id IS NULL THEN
    SELECT company_id INTO NEW.company_id FROM public.projects WHERE id = NEW.project_id;
  END IF;
  IF NEW.sale_number IS NULL OR NEW.sale_number <= 0 THEN
    SELECT candidate INTO NEW.sale_number
    FROM generate_series(1, (SELECT count(*)::integer + 1 FROM public.sales
      WHERE status <> 'cancelled' AND
        (CASE WHEN NEW.project_id IS NOT NULL THEN project_id = NEW.project_id ELSE company_id = NEW.company_id END))) candidate
    WHERE NOT EXISTS (SELECT 1 FROM public.sales s WHERE s.status <> 'cancelled'
      AND s.sale_number = candidate
      AND (CASE WHEN NEW.project_id IS NOT NULL THEN s.project_id = NEW.project_id ELSE s.company_id = NEW.company_id END))
    ORDER BY candidate LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

-- A cancelled contract must not keep its number reserved inside the block.
DROP INDEX IF EXISTS public.sales_project_sale_number_uidx;
DO $$ BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS sales_project_live_sale_number_uidx
    ON public.sales (project_id, sale_number)
    WHERE sale_number IS NOT NULL AND status <> 'cancelled';
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'Existing duplicate contract numbers inside a block: unique index skipped.';
END $$;