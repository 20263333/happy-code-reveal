ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS welcome_gender text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.profiles'::regclass AND conname = 'profiles_welcome_gender_check') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_welcome_gender_check CHECK (welcome_gender IN ('female', 'male'));
  END IF;
END $$;
COMMENT ON COLUMN public.profiles.welcome_gender IS 'Owner-selected employee gender for the spoken welcome; never inferred from a name. NULL means not configured.';

CREATE OR REPLACE FUNCTION public.guard_welcome_gender() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.welcome_gender IS NOT NULL) OR
     (TG_OP = 'UPDATE' AND NEW.welcome_gender IS DISTINCT FROM OLD.welcome_gender) THEN
    IF COALESCE(auth.role(), '') IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'Welcome voice must be set through the company owner staff form' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS profiles_guard_welcome_gender ON public.profiles;
CREATE TRIGGER profiles_guard_welcome_gender BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_welcome_gender();
REVOKE ALL ON FUNCTION public.guard_welcome_gender() FROM PUBLIC, anon, authenticated;