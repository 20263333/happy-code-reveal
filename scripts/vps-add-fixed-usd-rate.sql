-- Илова кардани сутунҳои қурби собит ва намуди қурб ба contract_templates ва sales
ALTER TABLE public.contract_templates
  ADD COLUMN IF NOT EXISTS fixed_usd_rate NUMERIC DEFAULT 9.30,
  ADD COLUMN IF NOT EXISTS usd_rate_mode TEXT DEFAULT 'fixed';

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS usd_rate NUMERIC;

-- Шарҳи сутунҳо
COMMENT ON COLUMN public.contract_templates.fixed_usd_rate IS 'Курси собити дохилии ширкат (масалан 9.30)';
COMMENT ON COLUMN public.contract_templates.usd_rate_mode IS 'Усули қурб: fixed (собит), floor (ҳадди ақал/коридор), nbt (Бонки миллӣ)';
COMMENT ON COLUMN public.sales.usd_rate IS 'Қурби доллар ҳангоми бастани шартнома (фиксация)';
