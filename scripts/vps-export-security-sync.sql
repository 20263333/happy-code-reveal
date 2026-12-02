-- Restrict only the two full-database export functions, if installed on this VPS.
BEGIN;
DO $$
BEGIN
  IF to_regprocedure('public.export_table_sql(text,text,integer,integer)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.export_table_sql(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.export_table_sql(text, text, integer, integer) TO service_role;
  END IF;
  IF to_regprocedure('public.export_table_list()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.export_table_list() FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.export_table_list() TO service_role;
  END IF;
END;
$$;
COMMIT;