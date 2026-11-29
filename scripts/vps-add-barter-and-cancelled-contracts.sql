-- ============================================================================
-- Муомилоти бартерӣ (маълумоти техпаспорт, фурӯш ва зарар) ва шартномаҳои қатъшуда
-- ============================================================================

-- 1. Сутунҳои иловагӣ барои ҷадвали barter_deals
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS car_vin text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS car_year integer;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS car_color text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS car_body_type text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS car_engine_type text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS car_owner_name text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS car_address text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS car_registration_reason text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS car_issued_by text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS car_issued_date text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS car_photo_url text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS tech_passport_photo_url text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS sold_price numeric DEFAULT 0;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS loss_amount numeric DEFAULT 0;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS profit_amount numeric DEFAULT 0;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS sold_date date;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS sold_notes text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS buyer_name text;
ALTER TABLE public.barter_deals ADD COLUMN IF NOT EXISTS buyer_phone text;

-- 2. Ҷадвали шартномаҳои қатъшуда (архив)
CREATE TABLE IF NOT EXISTS public.cancelled_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name text,
  customer_phone text,
  apartment_id uuid REFERENCES public.apartments(id) ON DELETE SET NULL,
  apartment_number text,
  full_price numeric DEFAULT 0,
  paid_amount numeric DEFAULT 0,
  penalty_amount numeric DEFAULT 0,
  refund_amount numeric DEFAULT 0,
  receipt_photo_url text,
  reason text,
  cancelled_by uuid,
  created_at timestamp with time zone DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cancelled_contracts_company ON public.cancelled_contracts(company_id);
CREATE INDEX IF NOT EXISTS idx_cancelled_contracts_project ON public.cancelled_contracts(project_id);
CREATE INDEX IF NOT EXISTS idx_cancelled_contracts_sale ON public.cancelled_contracts(sale_id);

ALTER TABLE public.cancelled_contracts ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "cancelled_contracts_select" ON public.cancelled_contracts
    FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE POLICY "cancelled_contracts_insert" ON public.cancelled_contracts
    FOR INSERT TO authenticated WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE POLICY "cancelled_contracts_update" ON public.cancelled_contracts
    FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE POLICY "cancelled_contracts_delete" ON public.cancelled_contracts
    FOR DELETE TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3. Захирагоҳи файлҳо барои ҳуҷҷатҳо ва забонхати шартномаҳои қатъшуда
INSERT INTO storage.buckets (id, name, public) VALUES ('cancelled-contracts', 'cancelled-contracts', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DO $$ BEGIN
  CREATE POLICY "cancelled_contracts_bucket_select" ON storage.objects
    FOR SELECT TO authenticated USING (bucket_id = 'cancelled-contracts');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE POLICY "cancelled_contracts_bucket_insert" ON storage.objects
    FOR INSERT TO authenticated WITH CHECK (bucket_id = 'cancelled-contracts');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
