-- Илова кардани сутунҳои шаблони чек ва чеки расход ба ҷадвали contract_templates
ALTER TABLE public.contract_templates ADD COLUMN IF NOT EXISTS docx_receipt_path text;
ALTER TABLE public.contract_templates ADD COLUMN IF NOT EXISTS docx_expense_receipt_path text;

NOTIFY pgrst, 'reload schema';
