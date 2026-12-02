import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const repair = readFileSync(new URL("./vps-export-security-sync.sql", import.meta.url), "utf8");

for (const [name, call] of [
  ["export_table_sql", "SELECT public.export_table_sql('public', 'companies', 300, 0) AS result"],
  ["export_table_list", "SELECT public.export_table_list() AS result"],
] as const) {
  test(`${name}: deny visitors and browser users, preserve server exports`, async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
        CREATE ROLE unrelated_user;
        CREATE FUNCTION public.export_table_sql(text, text, integer, integer)
          RETURNS text LANGUAGE sql SECURITY DEFINER AS $$ SELECT 'export-ok'::text $$;
        CREATE FUNCTION public.export_table_list()
          RETURNS text LANGUAGE sql SECURITY DEFINER AS $$ SELECT 'export-ok'::text $$;
        GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;
      `);
      await db.exec(repair);
      await db.exec(repair);
      for (const role of ["anon", "authenticated", "unrelated_user"]) {
        await db.exec(`SET ROLE ${role};`);
        await assert.rejects(() => db.query(call), /permission denied/);
        await db.exec("RESET ROLE;");
      }
      await db.exec("SET ROLE service_role;");
      assert.deepEqual((await db.query(call)).rows, [{ result: "export-ok" }]);
    } finally {
      await db.close();
    }
  });
}