ALTER TABLE public.contract_templates ADD COLUMN IF NOT EXISTS docx_schedule_path text;
ALTER TABLE public.contract_templates ADD COLUMN IF NOT EXISTS docx_expense_receipt_path text;
NOTIFY pgrst, 'reload schema';