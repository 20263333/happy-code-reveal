-- Compile fixed, tenant-scoped statements at deployment time, never from RPC input.
DO $migration$
DECLARE
  allowed text[] := ARRAY[
    'projects','floors','apartments','customers','customer_documents','customer_interactions',
    'contract_templates','sales','payment_schedule','payments','expenses','payables','payable_payments',
    'suppliers','warehouse_items','warehouse_receipts','warehouse_issues','materials','material_movements',
    'workers','attendance','worker_payments','subcontractors','subcontract_works','subcontract_acts',
    'subcontract_payments','equipment','equipment_usage','equipment_maintenance','project_budgets',
    'estimates','estimate_items','estimate_documents','resettlements','barter_deals','project_stages',
    'stage_updates','quality_checks','hidden_work_acts','site_incidents','permits','tax_reports','company_directors'
  ];
  tbl text;
  cols text;
  src_cols text;
  scope_sql text;
  clock_sql text;
  export_cases text := '';
  restore_cases text := '';
  trash_cases text := '';
  child_cases text := '';
BEGIN
  FOREACH tbl IN ARRAY allowed LOOP
    IF to_regclass(format('public.%I', tbl)) IS NULL THEN
      RAISE EXCEPTION 'Missing backup table: %', tbl;
    END IF;
    SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum),
           string_agg(format('src.%I', a.attname), ', ' ORDER BY a.attnum)
      INTO cols, src_cols
      FROM pg_attribute a
      WHERE a.attrelid = to_regclass(format('public.%I', tbl))
        AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '' AND a.attidentity <> 'a';
    scope_sql := replace(private.backup_scope_condition(tbl, 'src'), '$2', '_target_company');
    clock_sql := CASE WHEN EXISTS (
      SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass(format('public.%I', tbl))
        AND attname = 'updated_at' AND NOT attisdropped
    ) THEN 'GREATEST(src.created_at, src.updated_at)' ELSE 'src.created_at' END;
    export_cases := export_cases || format($branch$
      WHEN %L THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(src) ORDER BY %s), '[]'::jsonb)
          INTO _result FROM (
            SELECT * FROM public.%I src WHERE %s > _since AND %s
            ORDER BY %s ASC LIMIT 1000
          ) src;
    $branch$, tbl, clock_sql, tbl, clock_sql, scope_sql, clock_sql);
    restore_cases := restore_cases || format($branch$
      WHEN %L THEN
        INSERT INTO public.%I (%s)
          SELECT %s FROM jsonb_populate_recordset(NULL::public.%I, _rows) src
          WHERE %s ON CONFLICT (id) DO NOTHING;
        GET DIAGNOSTICS _inserted = ROW_COUNT;
    $branch$, tbl, tbl, cols, src_cols, tbl, scope_sql);
  END LOOP;

  -- Preserve the existing Super Admin trash targets, but resolve names only here.
  FOR tbl IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'id' AND NOT a.attisdropped)
    ORDER BY c.relname
  LOOP
    SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum),
           string_agg(format('src.%I', a.attname), ', ' ORDER BY a.attnum)
      INTO cols, src_cols
      FROM pg_attribute a
      WHERE a.attrelid = to_regclass(format('public.%I', tbl))
        AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '' AND a.attidentity <> 'a';
    trash_cases := trash_cases || format($branch$
      WHEN %L THEN
        INSERT INTO public.%I (%s)
          SELECT %s FROM jsonb_populate_record(NULL::public.%I, _rec.data) src
          ON CONFLICT (id) DO NOTHING;
        GET DIAGNOSTICS _n = ROW_COUNT;
        IF _n = 0 THEN
          SELECT count(*) INTO _n FROM public.%I WHERE id = (_rec.data->>'id')::uuid;
          IF _n = 0 THEN RAISE EXCEPTION 'Restore failed'; END IF;
        END IF;
    $branch$, tbl, tbl, cols, src_cols, tbl, tbl);
    IF tbl IN ('partner_payouts', 'worker_payments') THEN
      child_cases := child_cases || format($branch$
        WHEN %L THEN
          INSERT INTO public.%I (%s)
            SELECT %s FROM jsonb_populate_record(NULL::public.%I, _child.data) src
            ON CONFLICT (id) DO NOTHING;
      $branch$, tbl, tbl, cols, src_cols, tbl);
    END IF;
  END LOOP;

  EXECUTE format($ddl$
    CREATE OR REPLACE FUNCTION public.export_backup_rows(
      _table text, _since timestamptz DEFAULT '1970-01-01 00:00:00+00', _company_id uuid DEFAULT NULL
    ) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $fn$
    DECLARE _target_company uuid; _result jsonb;
    BEGIN
      IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Access denied'; END IF;
      IF private.is_platform_admin(auth.uid()) IS TRUE THEN
        _target_company := _company_id;
      ELSE
        IF private.has_role(auth.uid(), 'owner'::public.app_role) IS NOT TRUE THEN
          RAISE EXCEPTION 'Access denied';
        END IF;
        _target_company := private.user_company_id(auth.uid());
      END IF;
      IF _target_company IS NULL THEN RAISE EXCEPTION 'Company required'; END IF;
      CASE _table %s ELSE RAISE EXCEPTION 'Unsupported backup table'; END CASE;
      RETURN COALESCE(_result, '[]'::jsonb);
    END; $fn$;
  $ddl$, export_cases);

  EXECUTE format($ddl$
    CREATE OR REPLACE FUNCTION public.restore_backup_rows(
      _table text, _rows jsonb, _company_id uuid DEFAULT NULL
    ) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $fn$
    DECLARE _target_company uuid; _inserted integer;
    BEGIN
      IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Access denied'; END IF;
      IF private.is_platform_admin(auth.uid()) IS TRUE THEN
        _target_company := _company_id;
      ELSE
        IF private.has_role(auth.uid(), 'owner'::public.app_role) IS NOT TRUE THEN
          RAISE EXCEPTION 'Access denied';
        END IF;
        _target_company := private.user_company_id(auth.uid());
      END IF;
      IF _target_company IS NULL THEN RAISE EXCEPTION 'Company required'; END IF;
      IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Rows must be an array'; END IF;
      CASE _table %s ELSE RAISE EXCEPTION 'Unsupported backup table'; END CASE;
      RETURN _inserted;
    END; $fn$;
  $ddl$, restore_cases);

  EXECUTE format($ddl$
    CREATE OR REPLACE FUNCTION public.restore_deleted_record(_id uuid)
    RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $fn$
    DECLARE _rec public.deleted_records; _child public.deleted_records; _n integer;
    BEGIN
      IF auth.uid() IS NULL OR private.is_platform_admin(auth.uid()) IS NOT TRUE THEN
        RAISE EXCEPTION 'Access denied';
      END IF;
      SELECT * INTO _rec FROM public.deleted_records WHERE id = _id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Record not found'; END IF;
      CASE _rec.table_name %s ELSE RAISE EXCEPTION 'Unsupported restore table'; END CASE;
      IF _rec.table_name = 'expenses' THEN
        FOR _child IN SELECT * FROM public.deleted_records
          WHERE table_name IN ('partner_payouts', 'worker_payments')
            AND data->>'expense_id' = _rec.data->>'id' FOR UPDATE
        LOOP
          CASE _child.table_name %s ELSE RAISE EXCEPTION 'Unsupported child table'; END CASE;
          DELETE FROM public.deleted_records WHERE id = _child.id;
        END LOOP;
      END IF;
      DELETE FROM public.deleted_records WHERE id = _id;
    END; $fn$;
  $ddl$, trash_cases, child_cases);
END;
$migration$;
REVOKE EXECUTE ON FUNCTION public.export_backup_rows(text, timestamptz, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.restore_backup_rows(text, jsonb, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.restore_deleted_record(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_backup_rows(text, timestamptz, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.restore_backup_rows(text, jsonb, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.restore_deleted_record(uuid) TO authenticated, service_role;
