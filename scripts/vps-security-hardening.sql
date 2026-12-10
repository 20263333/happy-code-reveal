-- Security hardening shared by the hosted database and the VPS. Idempotent: safe to run on every deploy.
-- It must run AFTER the schema/policy sync scripts, because those re-grant EXECUTE on every public function.

CREATE SCHEMA IF NOT EXISTS private;

-- Who is calling: '' for direct database work (cron, triggers without a request), otherwise the request's role.
CREATE OR REPLACE FUNCTION private.request_role()
RETURNS text LANGUAGE sql STABLE SET search_path TO 'public'
AS $fn$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    '')
$fn$;

-- True for the server's own privileged calls, false for anything coming from a browser session.
CREATE OR REPLACE FUNCTION private.is_backend_call()
RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public', 'private'
AS $fn$ SELECT private.request_role() NOT IN ('anon', 'authenticated') $fn$;

-- The signed-in caller belongs to this company (or is a platform admin, or it is a server call).
CREATE OR REPLACE FUNCTION private.caller_in_company(_company_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $fn$
  SELECT private.is_backend_call()
      OR (auth.uid() IS NOT NULL AND _company_id IS NOT NULL
          AND (COALESCE(private.is_platform_admin(auth.uid()), false)
               OR COALESCE(private.user_company_id(auth.uid()) = _company_id, false)))
$fn$;

-- ---------- Role lookups answer only about the caller's own account ----------
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $fn$
  SELECT CASE WHEN private.is_backend_call() OR _user_id = auth.uid()
              THEN private.has_role(_user_id, _role) ELSE false END
$fn$;

CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $fn$
  SELECT CASE WHEN private.is_backend_call() OR _user_id = auth.uid()
              THEN private.is_platform_admin(_user_id) ELSE false END
$fn$;

CREATE OR REPLACE FUNCTION public.is_director(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $fn$
  SELECT CASE WHEN private.is_backend_call() OR _user_id = auth.uid()
              THEN EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role::text = 'director')
              ELSE false END
$fn$;

-- ---------- Cash desk: every action is tied to the caller's own company ----------
CREATE OR REPLACE FUNCTION public.cash_register_balance(_register_id uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'private'
AS $fn$
  SELECT CASE WHEN private.caller_in_company((SELECT company_id FROM public.cash_registers WHERE id = _register_id))
    THEN COALESCE((SELECT SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END)
                     FROM public.cash_operations WHERE register_id = _register_id), 0)
  END
$fn$;

CREATE OR REPLACE FUNCTION public.cash_shift_open(_register_id uuid, _opened_balance numeric, _note text DEFAULT NULL::text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $fn$
DECLARE _cid uuid; _sid uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Дастрасӣ нест'; END IF;
  SELECT company_id INTO _cid FROM public.cash_registers WHERE id = _register_id;
  IF _cid IS NULL THEN RAISE EXCEPTION 'Касса ёфт нашуд'; END IF;
  IF NOT private.caller_in_company(_cid) THEN RAISE EXCEPTION 'Дастрасӣ нест'; END IF;
  IF COALESCE(_opened_balance, 0) < 0 THEN RAISE EXCEPTION 'Маблағ хато'; END IF;
  IF EXISTS (SELECT 1 FROM public.cash_shifts WHERE register_id = _register_id AND status = 'open') THEN
    RAISE EXCEPTION 'Смена аллакай кушода аст';
  END IF;
  INSERT INTO public.cash_shifts(company_id, register_id, cashier_user_id, opened_balance, note)
  VALUES (_cid, _register_id, auth.uid(), COALESCE(_opened_balance, 0), _note)
  RETURNING id INTO _sid;
  UPDATE public.cash_operations
     SET shift_id = _sid
   WHERE register_id = _register_id AND shift_id IS NULL;
  RETURN _sid;
END; $fn$;

CREATE OR REPLACE FUNCTION public.cash_shift_close(_shift_id uuid, _declared_balance numeric, _note text DEFAULT NULL::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $fn$
DECLARE _sh public.cash_shifts; _sys numeric; _diff numeric;
BEGIN
  SELECT * INTO _sh FROM public.cash_shifts WHERE id = _shift_id;
  IF _sh.id IS NULL THEN RAISE EXCEPTION 'Смена ёфт нашуд'; END IF;
  -- Only the cashier who opened the shift, or the owner / accountant of that company, may close it.
  IF NOT (private.is_backend_call()
          OR (auth.uid() IS NOT NULL AND (
                COALESCE(private.is_platform_admin(auth.uid()), false)
                OR (COALESCE(private.user_company_id(auth.uid()) = _sh.company_id, false)
                    AND (_sh.cashier_user_id = auth.uid()
                         OR COALESCE(private.has_role(auth.uid(), 'owner'::public.app_role), false)
                         OR COALESCE(private.has_role(auth.uid(), 'accountant'::public.app_role), false)))))) THEN
    RAISE EXCEPTION 'Дастрасӣ нест';
  END IF;
  IF _sh.status = 'closed' THEN RAISE EXCEPTION 'Смена аллакай баста аст'; END IF;
  IF _declared_balance IS NULL OR _declared_balance < 0 THEN RAISE EXCEPTION 'Маблағ хато'; END IF;

  -- The system balance is always computed here from the recorded operations, never taken from the caller.
  SELECT _sh.opened_balance + COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0)
    INTO _sys FROM public.cash_operations WHERE shift_id = _shift_id;
  _diff := COALESCE(_declared_balance, 0) - COALESCE(_sys, 0);

  UPDATE public.cash_shifts
     SET status = 'closed', closed_at = now(),
         closed_balance_declared = _declared_balance,
         closed_balance_system = _sys,
         diff = _diff,
         note = COALESCE(_note, note)
   WHERE id = _shift_id;
  RETURN jsonb_build_object('ok', true, 'system', _sys, 'declared', _declared_balance, 'diff', _diff);
END; $fn$;

CREATE OR REPLACE FUNCTION public.cash_transfer(_from_register uuid, _to_register uuid, _amount numeric, _note text DEFAULT NULL::text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $fn$
DECLARE _cid_from uuid; _cid_to uuid; _cur_from text; _cur_to text; _sid_from uuid; _sid_to uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Дастрасӣ нест'; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'Маблағ хато'; END IF;
  SELECT company_id, currency INTO _cid_from, _cur_from FROM public.cash_registers WHERE id = _from_register;
  SELECT company_id, currency INTO _cid_to, _cur_to FROM public.cash_registers WHERE id = _to_register;
  IF _cid_from IS NULL OR _cid_to IS NULL THEN RAISE EXCEPTION 'Касса ёфт нашуд'; END IF;
  IF _cid_from <> _cid_to THEN RAISE EXCEPTION 'Кассаҳо аз ширкатҳои гуногунанд'; END IF;
  IF NOT private.caller_in_company(_cid_from) THEN RAISE EXCEPTION 'Дастрасӣ нест'; END IF;
  _sid_from := public.cash_current_shift(_from_register);
  _sid_to := public.cash_current_shift(_to_register);
  INSERT INTO public.cash_operations(company_id, register_id, shift_id, direction, source, amount, currency, operation_date, note, created_by)
    VALUES (_cid_from, _from_register, _sid_from, 'out', 'transfer_out', _amount, _cur_from, CURRENT_DATE, _note, auth.uid());
  INSERT INTO public.cash_operations(company_id, register_id, shift_id, direction, source, amount, currency, operation_date, note, created_by)
    VALUES (_cid_to, _to_register, _sid_to, 'in', 'transfer_in', _amount, _cur_to, CURRENT_DATE, _note, auth.uid());
END; $fn$;

-- A hand-entered cash operation: only a manual in/out by the person recording it, on their own company's
-- register, by the owner / accountant or by the cashier inside their own open shift. Payments, transfers
-- and opening balances are written only by the database's own routines.
DROP POLICY IF EXISTS cash_ops_insert ON public.cash_operations;
CREATE POLICY cash_ops_insert ON public.cash_operations AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (
    private.user_company_id(auth.uid()) = company_id
    AND created_by = auth.uid()
    AND amount > 0
    AND ((source = 'manual_in' AND direction = 'in') OR (source = 'manual_out' AND direction = 'out'))
    AND EXISTS (SELECT 1 FROM public.cash_registers r
                 WHERE r.id = cash_operations.register_id AND r.company_id = private.user_company_id(auth.uid()))
    AND (private.has_role(auth.uid(), 'owner'::public.app_role)
         OR private.has_role(auth.uid(), 'accountant'::public.app_role)
         OR EXISTS (SELECT 1 FROM public.cash_shifts s
                     WHERE s.id = cash_operations.shift_id AND s.register_id = cash_operations.register_id
                       AND s.status = 'open' AND s.cashier_user_id = auth.uid()))
  );

-- A shift is closed only through cash_shift_close, which computes the totals itself; a cashier can no longer
-- edit the stored balances of a shift directly.
DROP POLICY IF EXISTS cash_shifts_update ON public.cash_shifts;
CREATE POLICY cash_shifts_update ON public.cash_shifts AS PERMISSIVE FOR UPDATE TO authenticated
  USING (private.is_platform_admin(auth.uid())
         OR (private.has_role(auth.uid(), 'owner'::public.app_role) AND private.user_company_id(auth.uid()) = company_id))
  WITH CHECK (private.is_platform_admin(auth.uid())
         OR (private.has_role(auth.uid(), 'owner'::public.app_role) AND private.user_company_id(auth.uid()) = company_id));

-- ---------- Leads and salaries: the caller's own company only ----------
CREATE OR REPLACE FUNCTION public.distribute_unassigned_leads(_company_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $fn$
DECLARE
  _ids uuid[];
  _n int;
  _i int := 0;
  _count int := 0;
  _row record;
BEGIN
  IF _company_id IS NULL THEN RAISE EXCEPTION 'forbidden'; END IF;
  -- The owner or a director of this very company, a platform admin, or the server itself.
  IF NOT (private.is_backend_call()
          OR (auth.uid() IS NOT NULL AND (
                COALESCE(private.is_platform_admin(auth.uid()), false)
                OR (COALESCE(private.user_company_id(auth.uid()) = _company_id, false)
                    AND (COALESCE(private.has_role(auth.uid(), 'owner'::public.app_role), false)
                         OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role::text = 'director')))))) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT array_agg(id ORDER BY created_at) INTO _ids
    FROM public.sales_team_members
   WHERE company_id = _company_id AND kind = 'manager' AND is_active IS TRUE;

  _n := COALESCE(array_length(_ids, 1), 0);
  IF _n = 0 THEN
    RETURN 0;
  END IF;

  FOR _row IN
    SELECT id FROM public.customers
     WHERE company_id = _company_id AND assigned_manager_id IS NULL
     ORDER BY created_at
  LOOP
    _i := (_i % _n) + 1;
    UPDATE public.customers SET assigned_manager_id = _ids[_i] WHERE id = _row.id AND company_id = _company_id;
    _count := _count + 1;
  END LOOP;

  RETURN _count;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.accrue_worker_salaries(_company_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $fn$
DECLARE _w record; _m date; _cur date := date_trunc('month', CURRENT_DATE)::date; _n int := 0;
BEGIN
  IF _company_id IS NULL OR auth.uid() IS NULL THEN RETURN 0; END IF;
  -- COALESCE matters: a caller with no company gives NULL here, which must count as "no".
  IF NOT (COALESCE(private.is_platform_admin(auth.uid()), false)
          OR COALESCE(private.user_company_id(auth.uid()) = _company_id, false)) THEN
    RAISE EXCEPTION 'Дастрасӣ нест';
  END IF;

  FOR _w IN
    SELECT id, monthly_salary,
           date_trunc('month', COALESCE(salary_start_date, created_at::date))::date AS start_m
      FROM public.workers
     WHERE company_id = _company_id AND is_active AND COALESCE(monthly_salary,0) > 0
  LOOP
    _m := GREATEST(_w.start_m, (_cur - INTERVAL '24 months')::date);
    _m := date_trunc('month', _m)::date;
    WHILE _m <= _cur LOOP
      INSERT INTO public.salary_accruals(company_id, worker_id, period, amount)
      VALUES (_company_id, _w.id, _m, _w.monthly_salary)
      ON CONFLICT (worker_id, period) DO NOTHING;
      IF FOUND THEN _n := _n + 1; END IF;
      _m := (_m + INTERVAL '1 month')::date;
    END LOOP;
  END LOOP;
  RETURN _n;
END;
$fn$;

-- ---------- Subscription and limit fields of a company change only through a platform admin ----------
CREATE OR REPLACE FUNCTION public.companies_guard_privileged_updates()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $fn$
DECLARE _new jsonb := to_jsonb(NEW); _old jsonb := to_jsonb(OLD); _col text;
BEGIN
  IF current_setting('role', true) IN ('service_role', 'postgres')
     OR auth.uid() IS NULL
     OR COALESCE(private.is_platform_admin(auth.uid()), false) THEN
    RETURN NEW;
  END IF;

  FOREACH _col IN ARRAY ARRAY['subscription_tariff_id', 'subscription_started_at', 'subscription_expires_at',
    'max_staff', 'max_projects', 'max_blocks', 'enabled_modules', 'is_demo', 'demo_expires_at', 'status',
    'owner_user_id', 'kiosk_enabled']
  LOOP
    IF (_new -> _col) IS DISTINCT FROM (_old -> _col) THEN
      RAISE EXCEPTION 'Тағйири ин майдонҳо танҳо ба Super Admin иҷозат аст';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS companies_guard_privileged_updates_trg ON public.companies;
CREATE TRIGGER companies_guard_privileged_updates_trg BEFORE UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.companies_guard_privileged_updates();

-- ---------- Who may call what ----------
-- Server-only routines: no browser session (signed in or not) may call them.
DO $do$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname = ANY (ARRAY['sync_sale_payments', 'cash_current_shift', 'cash_pick_register',
         'export_storage_objects', 'admin_delete_company', 'consume_scan_credit', 'consume_ai_credit',
         'funnel_recent_messages', 'notification_view_counts', 'cleanup_expired_demo_accounts'])
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END
$do$;

-- Signed-in routines: never callable without signing in.
DO $do$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname = ANY (ARRAY['cash_register_balance', 'cash_shift_open', 'cash_shift_close', 'cash_transfer',
         'distribute_unassigned_leads', 'accrue_worker_salaries'])
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
  END LOOP;
END
$do$;
