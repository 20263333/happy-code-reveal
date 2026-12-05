-- ==============================================================================
-- Ислоҳи фурӯшҳои 100% нақдӣ ва фаъолсозии триггери автоматикии sync_sale_payments
-- ==============================================================================

-- 1. Таъмини мавҷудияти функсияи sync_sale_payments
ALTER TABLE public.payment_schedule ADD COLUMN IF NOT EXISTS paid_date date;
CREATE OR REPLACE FUNCTION public.sync_sale_payments(_sale_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _sale RECORD;
  _confirmed NUMERIC;
  _paid NUMERIC;
  _remaining NUMERIC;
  _sched_count INT;
  _total_sched NUMERIC;
  _allocated NUMERIC;
BEGIN
  SELECT s.*, c.id as cust_id INTO _sale
  FROM public.sales s
  LEFT JOIN public.customers c ON c.id = s.customer_id
  WHERE s.id = _sale_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO _confirmed
  FROM public.payments WHERE sale_id = _sale_id AND status = 'confirmed';

  _paid := LEAST(GREATEST(_confirmed, 0), _sale.full_price);
  _remaining := GREATEST(_sale.full_price - _paid, 0);

  UPDATE public.sales
  SET paid_amount = _paid,
      status = CASE
        WHEN status = 'cancelled' THEN status
        WHEN _paid >= full_price AND full_price > 0 THEN 'completed'::public.sale_status
        ELSE 'active'::public.sale_status END
  WHERE id = _sale_id;

  IF _sale.apartment_id IS NOT NULL AND _sale.status <> 'cancelled' THEN
    UPDATE public.apartments
    SET status = CASE WHEN _paid >= _sale.full_price AND _sale.full_price > 0 THEN 'sold'::public.apartment_status
                      ELSE 'installment'::public.apartment_status END
    WHERE id = _sale.apartment_id;
  END IF;

  IF _sale.status <> 'cancelled' AND _sale.customer_id IS NOT NULL THEN
    IF _paid >= _sale.full_price AND _sale.full_price > 0 THEN
      UPDATE public.customers SET status = 'active'
        WHERE id = _sale.customer_id AND status <> 'closed';
    ELSIF _paid > 0 THEN
      UPDATE public.customers SET status = 'booking'
        WHERE id = _sale.customer_id AND status = 'new';
    END IF;
  END IF;

  -- Ҳамоҳангсозии ҷадвали пардохтҳо
  SELECT count(*) INTO _sched_count FROM public.payment_schedule WHERE sale_id = _sale_id;
  IF _sched_count > 0 THEN
    UPDATE public.payment_schedule
    SET status = 'cancelled', paid_date = NULL
    WHERE sale_id = _sale_id AND _sale.status = 'cancelled';

    IF _sale.status <> 'cancelled' THEN
      SELECT COALESCE(SUM(amount), 0) INTO _total_sched
      FROM public.payment_schedule WHERE sale_id = _sale_id;

      _allocated := GREATEST(_paid - GREATEST(_sale.full_price - _total_sched, 0), 0);

      UPDATE public.payment_schedule
      SET status = CASE
            WHEN _allocated >= running_sum THEN 'paid'
            WHEN _allocated > running_sum - s.amount THEN 'partial'
            ELSE 'pending'
          END,
          paid_date = CASE
            WHEN _allocated >= running_sum THEN COALESCE(paid_date, CURRENT_DATE)
            ELSE NULL
          END
      FROM (
        SELECT id, amount,
               SUM(amount) OVER (ORDER BY due_date ASC, id ASC) AS running_sum
        FROM public.payment_schedule
        WHERE sale_id = _sale_id
      ) s
      WHERE public.payment_schedule.id = s.id;
    END IF;
  END IF;
END;
$$;

-- 2. Триггер барои таблитсаи public.payments
CREATE OR REPLACE FUNCTION public.trg_sync_sale_payments()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.sale_id IS NOT NULL THEN
      PERFORM public.sync_sale_payments(OLD.sale_id);
    END IF;
    RETURN OLD;
  ELSE
    IF NEW.sale_id IS NOT NULL THEN
      PERFORM public.sync_sale_payments(NEW.sale_id);
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.sale_id IS DISTINCT FROM NEW.sale_id AND OLD.sale_id IS NOT NULL THEN
      PERFORM public.sync_sale_payments(OLD.sale_id);
    END IF;
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_sync_sale ON public.payments;
CREATE TRIGGER trg_payments_sync_sale
AFTER INSERT OR UPDATE OR DELETE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.trg_sync_sale_payments();

-- 3. Ҳамаи пардохтҳои интизорӣ (pending) барои фурӯшҳои 100% нақдиро тасдиқ мекунем
UPDATE public.payments p
SET status = 'confirmed',
    confirmed_at = COALESCE(p.confirmed_at, now()),
    confirmed_by = COALESCE(p.confirmed_by, p.created_by)
FROM public.sales s
WHERE p.sale_id = s.id
  AND (s.installment_months = 0 OR s.installment_months IS NULL)
  AND p.status = 'pending'
  AND s.status <> 'cancelled';

-- 4. Барои фурӯшҳои нақдии 100%, ки пардохташон сабт нашудааст ё paid_amount = 0 аст,
-- пардохти тасдиқшуда бо маблағи пурра эҷод мекунем:
INSERT INTO public.payments (
  sale_id,
  amount,
  payment_method,
  note,
  currency,
  payment_date,
  created_at,
  status,
  confirmed_by,
  confirmed_at
)
SELECT 
  s.id,
  s.full_price,
  'cash',
  'Пардохти 100% (пурра)',
  COALESCE(s.currency, 'TJS'),
  COALESCE(s.created_at::date, CURRENT_DATE),
  s.created_at,
  'confirmed',
  s.created_by,
  s.created_at
FROM public.sales s
WHERE (s.installment_months = 0 OR s.installment_months IS NULL)
  AND (s.paid_amount = 0 OR s.paid_amount IS NULL OR s.paid_amount < s.full_price)
  AND s.full_price > 0
  AND s.status <> 'cancelled'
  AND NOT EXISTS (
    SELECT 1 FROM public.payments p 
    WHERE p.sale_id = s.id AND p.status = 'confirmed'
  );

-- 5. Бозпас ҳамоҳанг кардани ҳамаи фурӯшҳо (re-sync)
DO $$
DECLARE
  _r RECORD;
BEGIN
  FOR _r IN
    SELECT id FROM public.sales WHERE status <> 'cancelled'
  LOOP
    PERFORM public.sync_sale_payments(_r.id);
  END LOOP;
END $$;
