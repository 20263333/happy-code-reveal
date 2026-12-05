-- Cancelled contracts keep their history but do not reserve numbers or apartments.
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
-- VPS uses a differently named legacy trigger function; keep the same rule there.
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
CREATE OR REPLACE FUNCTION public.release_sale_apartment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status <> 'cancelled' OR OLD.status = 'cancelled' THEN RETURN NEW; END IF;
  END IF;
  -- Lock the apartment and never release one still occupied by another live sale.
  PERFORM 1 FROM public.apartments WHERE id = OLD.apartment_id FOR UPDATE;
  UPDATE public.apartments a
  SET status = 'empty', hold_customer_id = NULL, hold_until = NULL, hold_note = NULL
  WHERE a.id = OLD.apartment_id AND a.project_id = OLD.project_id
    AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = a.project_id AND p.company_id = OLD.company_id)
    AND (a.hold_customer_id IS NULL OR a.hold_customer_id = OLD.customer_id)
    AND NOT EXISTS (SELECT 1 FROM public.sales s WHERE s.apartment_id = a.id AND s.status <> 'cancelled');
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_release_sale_apartment ON public.sales;
CREATE TRIGGER trg_release_sale_apartment AFTER DELETE OR UPDATE OF status ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.release_sale_apartment();

CREATE OR REPLACE FUNCTION public.release_customer_holds()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.apartments a
  SET hold_customer_id = NULL, hold_until = NULL, hold_note = NULL,
      status = CASE WHEN a.status = 'reserved' AND NOT EXISTS
        (SELECT 1 FROM public.sales s WHERE s.apartment_id = a.id AND s.status <> 'cancelled')
        THEN 'empty'::public.apartment_status ELSE a.status END
  WHERE a.hold_customer_id = OLD.id
    AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = a.project_id AND p.company_id = OLD.company_id);
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS trg_release_customer_holds ON public.customers;
CREATE TRIGGER trg_release_customer_holds BEFORE DELETE ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.release_customer_holds();

REVOKE ALL ON FUNCTION public.assign_sale_number(), public.trg_auto_sale_number(),
  public.release_sale_apartment(), public.release_customer_holds() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_sale_number(), public.trg_auto_sale_number(),
  public.release_sale_apartment(), public.release_customer_holds() TO service_role;