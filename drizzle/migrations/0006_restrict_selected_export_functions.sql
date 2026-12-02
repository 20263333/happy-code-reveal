REVOKE EXECUTE ON FUNCTION public.export_table_sql(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.export_table_sql(text, text, integer, integer) TO service_role;
REVOKE EXECUTE ON FUNCTION public.export_table_list() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.export_table_list() TO service_role;