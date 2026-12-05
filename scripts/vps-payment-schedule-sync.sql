-- Add only the field required by the VPS payment trigger; never rewrite history.
BEGIN;
ALTER TABLE public.payment_schedule ADD COLUMN IF NOT EXISTS paid_date date;
NOTIFY pgrst, 'reload schema';
COMMIT;