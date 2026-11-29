-- Ҳамоҳангсозии тарзи пардохт (нақд / бенақд) ва бонкҳо барои хароҷот (expenses)
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS payment_method text DEFAULT 'cash'::text;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS payment_bank text;

CREATE INDEX IF NOT EXISTS idx_expenses_payment_method ON public.expenses (payment_method);
