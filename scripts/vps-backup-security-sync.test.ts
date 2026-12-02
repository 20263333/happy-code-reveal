import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const repair = readFileSync(new URL("./vps-backup-security-sync.sql", import.meta.url), "utf8");
const company = "00000000-0000-0000-0000-000000000001";
const otherCompany = "00000000-0000-0000-0000-000000000002";
const owner = "00000000-0000-0000-0000-000000000003";
const admin = "00000000-0000-0000-0000-000000000004";
const outsider = "00000000-0000-0000-0000-000000000005";
const record = "00000000-0000-0000-0000-000000000006";
const child = "00000000-0000-0000-0000-000000000007";
const trash = "00000000-0000-0000-0000-000000000008";
const tables = repair.match(/allowed text\[\] := ARRAY\[([\s\S]*?)\];/)?.[1]?.match(/'([a-z_]+)'/g)?.map((s) => s.slice(1, -1)) ?? [];

async function fixture() {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA private;
    CREATE TYPE public.app_role AS ENUM ('owner');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
      SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE FUNCTION private.is_platform_admin(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT $1 = '${admin}'::uuid $$;
    CREATE FUNCTION private.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql AS $$ SELECT $1 = '${owner}'::uuid $$;
    CREATE FUNCTION private.user_company_id(uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT '${company}'::uuid $$;
    CREATE TABLE public.deleted_records(id uuid PRIMARY KEY, table_name text, data jsonb);
    CREATE TABLE public.partner_payouts(id uuid PRIMARY KEY, company_id uuid, expense_id uuid);
    CREATE FUNCTION private.backup_scope_condition(text,text) RETURNS text LANGUAGE sql AS $$
      SELECT CASE WHEN $1 = 'customer_documents'
        THEN 'EXISTS (SELECT 1 FROM public.customers c WHERE c.id = src.customer_id AND c.company_id = $2)'
        ELSE 'src.company_id = $2' END $$;
  `);
  for (const table of tables) {
    await db.exec(`CREATE TABLE public.${table}(
      id uuid PRIMARY KEY, company_id uuid, customer_id uuid, expense_id uuid,
      created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
      amount numeric DEFAULT 0, doubled numeric GENERATED ALWAYS AS (amount * 2) STORED
    );`);
  }
  await db.exec(repair);
  await db.exec(repair);
  return db;
}

async function signIn(db: PGlite, id: string) {
  await db.exec(`RESET ROLE; SET test.uid = '${id}'; SET ROLE authenticated;`);
}

test("export: owner sees only their company; anonymous and non-owners cannot export", async () => {
  const db = await fixture();
  try {
    await db.exec(`INSERT INTO public.projects(id, company_id, amount) VALUES
      ('${record}', '${company}', 25), ('${child}', '${otherCompany}', 99);`);
    await signIn(db, owner);
    const result = await db.query<{ rows: Array<{ amount: number }> }>(
      "SELECT public.export_backup_rows('projects', '1970-01-01', $1) AS rows", [otherCompany]);
    assert.deepEqual(result.rows[0]?.rows.map((r) => r.amount), [25]);
    await assert.rejects(() => db.query("SELECT public.export_backup_rows('projects; DROP TABLE projects', '1970-01-01', $1)", [company]), /Unsupported backup table/);
    await signIn(db, outsider);
    await assert.rejects(() => db.query("SELECT public.export_backup_rows('projects')"), /Access denied/);
    await db.exec("RESET ROLE; SET ROLE anon;");
    await assert.rejects(() => db.query("SELECT public.export_backup_rows('projects')"), /permission denied/);
  } finally { await db.close(); }
});

test("backup restore: ignore foreign-company rows and preserve indirect tenant scope", async () => {
  const db = await fixture();
  try {
    await db.exec(`INSERT INTO public.customers(id,company_id) VALUES ('${record}','${company}'),('${child}','${otherCompany}');`);
    await signIn(db, owner);
    const rows = [{ id: record, company_id: company, amount: 25, doubled: 999 }, { id: child, company_id: otherCompany, amount: 99 }];
    assert.deepEqual((await db.query("SELECT public.restore_backup_rows('projects', $1::jsonb, $2) AS count", [JSON.stringify(rows), otherCompany])).rows, [{ count: 1 }]);
    const docs = [{ id: record, customer_id: record, company_id: otherCompany }, { id: child, customer_id: child, company_id: company }];
    assert.deepEqual((await db.query("SELECT public.restore_backup_rows('customer_documents', $1::jsonb) AS count", [JSON.stringify(docs)])).rows, [{ count: 1 }]);
    await assert.rejects(() => db.query("SELECT public.restore_backup_rows('projects', '{}'::jsonb)"), /Rows must be an array/);
    await signIn(db, outsider);
    await assert.rejects(() => db.query("SELECT public.restore_backup_rows('projects', '[]'::jsonb)"), /Access denied/);
    await db.exec("RESET ROLE;");
    assert.deepEqual((await db.query("SELECT amount,doubled FROM public.projects")).rows, [{ amount: "25", doubled: "50" }]);
  } finally { await db.close(); }
});

test("trash restore: admin-only, static targets, restore expense children atomically", async () => {
  const db = await fixture();
  try {
    await db.query("INSERT INTO public.deleted_records VALUES ($1,'expenses',$2),($3,'worker_payments',$4)", [trash, JSON.stringify({ id: record, company_id: company, amount: 25 }), child, JSON.stringify({ id: child, company_id: company, expense_id: record, amount: 10 })]);
    await signIn(db, owner);
    await assert.rejects(() => db.query("SELECT public.restore_deleted_record($1)", [trash]), /Access denied/);
    await signIn(db, admin);
    await db.query("SELECT public.restore_deleted_record($1)", [trash]);
    await db.exec("RESET ROLE;");
    assert.deepEqual((await db.query("SELECT id FROM public.expenses")).rows, [{ id: record }]);
    assert.deepEqual((await db.query("SELECT expense_id FROM public.worker_payments")).rows, [{ expense_id: record }]);
    assert.deepEqual((await db.query("SELECT * FROM public.deleted_records")).rows, []);
    await db.query("INSERT INTO public.deleted_records VALUES ($1,'projects; DROP TABLE projects',$2)", [trash, JSON.stringify({ id: record })]);
    await signIn(db, admin);
    await assert.rejects(() => db.query("SELECT public.restore_deleted_record($1)", [trash]), /Unsupported restore table/);
    await db.exec("RESET ROLE;");
    const defs = await db.query<{ definition: string }>("SELECT pg_get_functiondef(oid) AS definition FROM pg_proc WHERE proname IN ('export_backup_rows','restore_backup_rows','restore_deleted_record')");
    assert.equal(defs.rows.length, 3);
    for (const row of defs.rows) assert.doesNotMatch(row.definition, /\bEXECUTE\b/i);
  } finally { await db.close(); }
});