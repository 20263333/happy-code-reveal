-- =====================================================================
-- VPS Migration: Telegram Bots (Sales & Mortgage), Payment Banks & Funding
-- =====================================================================

-- 1. Add payment_bank to payments table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'payment_bank'
  ) THEN
    ALTER TABLE public.payments ADD COLUMN payment_bank text;
  END IF;
END $$;

-- 2. Add funding_source, payment_bank, payment_method to expenses if missing
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'expenses' AND column_name = 'funding_source'
  ) THEN
    ALTER TABLE public.expenses ADD COLUMN funding_source text DEFAULT 'construction';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'expenses' AND column_name = 'payment_bank'
  ) THEN
    ALTER TABLE public.expenses ADD COLUMN payment_bank text;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'expenses' AND column_name = 'payment_method'
  ) THEN
    ALTER TABLE public.expenses ADD COLUMN payment_method text DEFAULT 'cash';
  END IF;
END $$;

-- 3. Add expense_id to partner_payouts if missing
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'partner_payouts'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'partner_payouts' AND column_name = 'expense_id'
    ) THEN
      ALTER TABLE public.partner_payouts ADD COLUMN expense_id uuid REFERENCES public.expenses(id) ON DELETE SET NULL;
    END IF;
  END IF;
END $$;

-- 4. Create or update company_telegram_settings table
CREATE TABLE IF NOT EXISTS public.company_telegram_settings (
  company_id uuid PRIMARY KEY,
  bot_token text,
  chat_id text,
  enabled boolean DEFAULT false,
  mortgage_bot_token text,
  mortgage_chat_id text,
  mortgage_enabled boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Ensure all columns exist in company_telegram_settings
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'company_telegram_settings' AND column_name = 'mortgage_bot_token') THEN
    ALTER TABLE public.company_telegram_settings ADD COLUMN mortgage_bot_token text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'company_telegram_settings' AND column_name = 'mortgage_chat_id') THEN
    ALTER TABLE public.company_telegram_settings ADD COLUMN mortgage_chat_id text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'company_telegram_settings' AND column_name = 'mortgage_enabled') THEN
    ALTER TABLE public.company_telegram_settings ADD COLUMN mortgage_enabled boolean DEFAULT false;
  END IF;
END $$;

-- 5. Create telegram_sale_notifications table
CREATE TABLE IF NOT EXISTS public.telegram_sale_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL,
  event text NOT NULL,
  chat_id text NOT NULL,
  message_id bigint,
  status text NOT NULL DEFAULT 'pending',
  error text,
  sent_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tg_sale_notifications_sale ON public.telegram_sale_notifications(sale_id);

-- 6. Create telegram_mortgage_notifications table
CREATE TABLE IF NOT EXISTS public.telegram_mortgage_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL,
  chat_id text NOT NULL,
  message_id bigint,
  status text NOT NULL DEFAULT 'pending',
  error text,
  sent_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tg_mortgage_notifications_payment ON public.telegram_mortgage_notifications(payment_id);

-- 7. Backfill existing partner_payouts into expenses if missing
DO $$
DECLARE
  p RECORD;
  new_exp_id uuid;
  p_name text;
  f_source text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'partner_payouts'
  ) THEN
    RETURN;
  END IF;

  FOR p IN 
    SELECT pp.id, pp.project_id, pp.director_user_id, pp.amount, pp.paid_date, pp.note, pp.created_by,
           pr.fullname as prof_name,
           (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = pp.director_user_id LIMIT 1) as prof_role
    FROM public.partner_payouts pp
    LEFT JOIN public.profiles pr ON pr.id = pp.director_user_id
    WHERE pp.expense_id IS NULL AND pp.project_id IS NOT NULL
  LOOP
    p_name := coalesce(p.prof_name, 'Шарик');
    IF p_name ~* 'фурӯш|фуруш|продаж|sales' OR coalesce(p.prof_role, '') = 'manager' THEN
      f_source := 'partner_sales';
    ELSE
      f_source := 'partner_project';
    END IF;

    INSERT INTO public.expenses (
      project_id,
      amount,
      category,
      description,
      employee_name,
      expense_date,
      currency,
      funding_source,
      created_by
    ) VALUES (
      p.project_id,
      p.amount,
      'other',
      CASE WHEN p.note IS NOT NULL AND length(p.note) > 0 THEN 'Тақсими даромад: ' || p_name || ' (' || p.note || ')' ELSE 'Тақсими даромад ба ' || p_name END,
      p_name,
      coalesce(p.paid_date::text, CURRENT_DATE::text),
      'TJS',
      f_source,
      p.created_by
    ) RETURNING id INTO new_exp_id;

    UPDATE public.partner_payouts SET expense_id = new_exp_id WHERE id = p.id;
  END LOOP;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Partner payouts sync skipped: %', SQLERRM;
END $$;

-- 8. Enable RLS and grants
ALTER TABLE public.company_telegram_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_sale_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_mortgage_notifications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  DROP POLICY IF EXISTS "company_telegram_settings_access" ON public.company_telegram_settings;
  CREATE POLICY "company_telegram_settings_access" ON public.company_telegram_settings
    FOR ALL USING (true) WITH CHECK (true);

  DROP POLICY IF EXISTS "telegram_sale_notifications_access" ON public.telegram_sale_notifications;
  CREATE POLICY "telegram_sale_notifications_access" ON public.telegram_sale_notifications
    FOR ALL USING (true) WITH CHECK (true);

  DROP POLICY IF EXISTS "telegram_mortgage_notifications_access" ON public.telegram_mortgage_notifications;
  CREATE POLICY "telegram_mortgage_notifications_access" ON public.telegram_mortgage_notifications
    FOR ALL USING (true) WITH CHECK (true);
END $$;

GRANT ALL ON public.company_telegram_settings TO authenticated, service_role;
GRANT ALL ON public.telegram_sale_notifications TO authenticated, service_role;
GRANT ALL ON public.telegram_mortgage_notifications TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
