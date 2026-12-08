CREATE TABLE IF NOT EXISTS public.company_sheets (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  spreadsheet_id text NOT NULL,
  spreadsheet_url text NOT NULL,
  last_synced_at timestamptz,
  last_status text NOT NULL DEFAULT 'pending',
  last_error text,
  row_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.company_sheets IS 'Google Sheets copy of each company''s data; server-only (service role), the sheet is a read-only copy and never feeds back.';
REVOKE ALL ON public.company_sheets FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.company_sheets TO service_role;
ALTER TABLE public.company_sheets ENABLE ROW LEVEL SECURITY;