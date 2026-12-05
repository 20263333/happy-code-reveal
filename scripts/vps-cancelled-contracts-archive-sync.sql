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
  created_at timestamptz DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cancelled_contracts TO authenticated;
GRANT ALL ON public.cancelled_contracts TO service_role;
ALTER TABLE public.cancelled_contracts ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_cancelled_contracts_company ON public.cancelled_contracts(company_id);
CREATE INDEX IF NOT EXISTS idx_cancelled_contracts_project ON public.cancelled_contracts(project_id);
DROP POLICY IF EXISTS cancelled_contracts_tenant_access ON public.cancelled_contracts;
CREATE POLICY cancelled_contracts_tenant_access ON public.cancelled_contracts FOR ALL TO authenticated
USING (company_id = public.user_company_id(auth.uid()) AND (project_id IS NULL OR public.user_can_access_project(auth.uid(), project_id)))
WITH CHECK (company_id = public.user_company_id(auth.uid()) AND (project_id IS NULL OR public.user_can_access_project(auth.uid(), project_id)));
DROP POLICY IF EXISTS cancelled_contracts_tenant_boundary ON public.cancelled_contracts;
CREATE POLICY cancelled_contracts_tenant_boundary ON public.cancelled_contracts AS RESTRICTIVE FOR ALL TO authenticated
USING (company_id = public.user_company_id(auth.uid()) AND (project_id IS NULL OR public.user_can_access_project(auth.uid(), project_id)))
WITH CHECK (company_id = public.user_company_id(auth.uid()) AND (project_id IS NULL OR public.user_can_access_project(auth.uid(), project_id)));
