-- =========================================================================
-- Танзими худкори рақами шартнома (sale_number) ва пур кардани фурӯшҳои пешина
-- =========================================================================

-- 1. Таъмини мавҷудияти сутуни sale_number
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS sale_number integer;

-- Индекс барои ҷустуҷӯ ва тартибдиҳии зуд
CREATE INDEX IF NOT EXISTS idx_sales_company_sale_number ON public.sales (company_id, sale_number);
CREATE INDEX IF NOT EXISTS idx_sales_project_sale_number ON public.sales (project_id, sale_number);

-- 2. Пур кардани сабтҳои кӯҳнае, ки sale_number надоранд (IS NULL)
DO $$
DECLARE
  rec RECORD;
  next_num integer;
BEGIN
  -- Барои ҳар як фурӯши бе рақам бо тартиби сохташавӣ рақам мегузорем
  FOR rec IN
    SELECT id, company_id, project_id
    FROM public.sales
    WHERE sale_number IS NULL OR sale_number <= 0
    ORDER BY created_at ASC, id ASC
  LOOP
    IF rec.company_id IS NOT NULL THEN
      SELECT COALESCE(MAX(sale_number), 0) + 1 INTO next_num
      FROM public.sales
      WHERE company_id = rec.company_id AND sale_number IS NOT NULL AND sale_number > 0;
    ELSIF rec.project_id IS NOT NULL THEN
      SELECT COALESCE(MAX(sale_number), 0) + 1 INTO next_num
      FROM public.sales
      WHERE project_id = rec.project_id AND sale_number IS NOT NULL AND sale_number > 0;
    ELSE
      SELECT COALESCE(MAX(sale_number), 0) + 1 INTO next_num
      FROM public.sales
      WHERE sale_number IS NOT NULL AND sale_number > 0;
    END IF;

    IF next_num IS NULL OR next_num < 1 THEN
      next_num := 1;
    END IF;

    UPDATE public.sales
    SET sale_number = next_num
    WHERE id = rec.id;
  END LOOP;
END $$;

-- 3. Функсия ва триггер барои тавлиди худкори рақами шартнома ҳангоми INSERT
CREATE OR REPLACE FUNCTION public.trg_auto_sale_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  max_num integer;
BEGIN
  IF NEW.sale_number IS NULL OR NEW.sale_number <= 0 THEN
    IF NEW.company_id IS NOT NULL THEN
      SELECT COALESCE(MAX(sale_number), 0) INTO max_num
      FROM public.sales
      WHERE company_id = NEW.company_id AND sale_number IS NOT NULL;
    ELSIF NEW.project_id IS NOT NULL THEN
      SELECT COALESCE(MAX(sale_number), 0) INTO max_num
      FROM public.sales
      WHERE project_id = NEW.project_id AND sale_number IS NOT NULL;
    ELSE
      SELECT COALESCE(MAX(sale_number), 0) INTO max_num
      FROM public.sales
      WHERE sale_number IS NOT NULL;
    END IF;

    NEW.sale_number := COALESCE(max_num, 0) + 1;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_sale_number ON public.sales;
CREATE TRIGGER trg_assign_sale_number
BEFORE INSERT ON public.sales
FOR EACH ROW
EXECUTE FUNCTION public.trg_auto_sale_number();

-- 4. Иҷозати навсозии sale_number барои корбарони система
GRANT UPDATE(sale_number) ON public.sales TO authenticated, service_role;
