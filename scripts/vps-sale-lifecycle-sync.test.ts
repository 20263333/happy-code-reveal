import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { firstAvailableSaleNumber } from "../src/lib/sale-number-rules";

const sql = readFileSync(new URL("./vps-sale-lifecycle-sync.sql", import.meta.url), "utf8");
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
async function fixture() {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TYPE public.apartment_status AS ENUM ('empty', 'reserved', 'sold', 'installment', 'unavailable');
    CREATE TABLE companies(id uuid PRIMARY KEY);
    CREATE TABLE projects(id uuid PRIMARY KEY, company_id uuid REFERENCES companies);
    CREATE TABLE customers(id uuid PRIMARY KEY, company_id uuid REFERENCES companies);
    CREATE TABLE apartments(id uuid PRIMARY KEY, project_id uuid REFERENCES projects, status apartment_status,
      hold_customer_id uuid REFERENCES customers ON DELETE SET NULL, hold_until timestamptz, hold_note text);
    CREATE TABLE sales(id uuid PRIMARY KEY, company_id uuid, project_id uuid, apartment_id uuid REFERENCES apartments,
      customer_id uuid REFERENCES customers ON DELETE CASCADE, status text, sale_number integer);
    INSERT INTO companies VALUES ('${id(1)}'), ('${id(2)}');
    INSERT INTO projects VALUES ('${id(11)}','${id(1)}'), ('${id(12)}','${id(2)}'), ('${id(13)}','${id(1)}');
    INSERT INTO customers VALUES ('${id(21)}','${id(1)}'), ('${id(22)}','${id(2)}'), ('${id(23)}','${id(1)}');
    INSERT INTO apartments VALUES ('${id(31)}','${id(11)}','installment','${id(21)}', now(), 'hold'),
      ('${id(32)}','${id(12)}','sold',NULL,NULL,NULL);
    INSERT INTO sales VALUES ('${id(41)}','${id(1)}','${id(11)}','${id(31)}','${id(21)}','active',1),
      ('${id(42)}','${id(2)}','${id(12)}','${id(32)}','${id(22)}','completed',1);`);
  await db.exec(sql);
  await db.exec(`CREATE TRIGGER trg_assign_sale_number BEFORE INSERT ON sales FOR EACH ROW EXECUTE FUNCTION assign_sale_number();`);
  return db;
}
test("number 1 becomes available when absent; occupied 1 stays unavailable", () => {
  assert.equal(firstAvailableSaleNumber([2, 3]), 1);
  assert.equal(firstAvailableSaleNumber([1, 3]), 2);
  assert.equal(firstAvailableSaleNumber([0, NaN, -1, 1.5]), 1);
});
test("cancellation frees the apartment and number 1 while preserving the original contract number", async () => {
  const db = await fixture();
  try {
    await db.exec(`UPDATE sales SET status='cancelled' WHERE id='${id(41)}';
      INSERT INTO sales VALUES ('${id(43)}',NULL,'${id(13)}',NULL,'${id(23)}','active',NULL);`);
    const apartment = (await db.query("SELECT status, hold_customer_id, hold_until, hold_note FROM apartments WHERE id=$1", [id(31)])).rows[0];
    assert.deepEqual(apartment, { status: "empty", hold_customer_id: null, hold_until: null, hold_note: null });
    const rows = (await db.query<{ sale_number: number; status: string }>("SELECT sale_number,status FROM sales WHERE company_id=$1 ORDER BY id", [id(1)])).rows;
    assert.deepEqual(rows, [{ sale_number: 1, status: "cancelled" }, { sale_number: 1, status: "active" }]);
  } finally { await db.close(); }
});
test("deleting a customer cascades contracts and frees their apartment but not another company's apartment", async () => {
  const db = await fixture();
  try {
    await db.exec(`DELETE FROM customers WHERE id='${id(21)}';`);
    assert.deepEqual((await db.query("SELECT status FROM apartments ORDER BY id")).rows, [{ status: "empty" }, { status: "sold" }]);
    assert.deepEqual((await db.query("SELECT sale_number,company_id FROM sales")).rows, [{ sale_number: 1, company_id: id(2) }]);
    await db.exec(`INSERT INTO sales VALUES ('${id(43)}','${id(1)}','${id(13)}',NULL,'${id(23)}','active',NULL);`);
    assert.equal((await db.query<{ sale_number: number }>("SELECT sale_number FROM sales WHERE id=$1", [id(43)])).rows[0]?.sale_number, 1);
  } finally { await db.close(); }
});
test("cancelling one contract cannot free an apartment with another live contract", async () => {
  const db = await fixture();
  try {
    await db.exec(`INSERT INTO sales VALUES ('${id(43)}','${id(1)}','${id(11)}','${id(31)}','${id(21)}','active',2);
      UPDATE sales SET status='cancelled' WHERE id='${id(41)}';`);
    assert.equal((await db.query<{ status: string }>("SELECT status FROM apartments WHERE id=$1", [id(31)])).rows[0]?.status, "installment");
    await db.exec(`UPDATE sales SET status='cancelled' WHERE id='${id(43)}';`);
    assert.equal((await db.query<{ status: string }>("SELECT status FROM apartments WHERE id=$1", [id(31)])).rows[0]?.status, "empty");
  } finally { await db.close(); }
});
test("deleting a sale releases its apartment without a separate UI update", async () => {
  const db = await fixture();
  try {
    await db.exec(`DELETE FROM sales WHERE id='${id(41)}';`);
    assert.equal((await db.query<{ status: string }>("SELECT status FROM apartments WHERE id=$1", [id(31)])).rows[0]?.status, "empty");
  } finally { await db.close(); }
});
test("customer deletion also clears their unsold reservation", async () => {
  const db = await fixture();
  try {
    await db.exec(`INSERT INTO apartments VALUES ('${id(33)}','${id(11)}','reserved','${id(21)}',now(),'booking');
      DELETE FROM customers WHERE id='${id(21)}';`);
    assert.deepEqual((await db.query("SELECT status,hold_customer_id FROM apartments WHERE id=$1", [id(33)])).rows[0], { status: "empty", hold_customer_id: null });
  } finally { await db.close(); }
});
test("a malformed cross-tenant sale cannot release another company's apartment", async () => {
  const db = await fixture();
  try {
    await db.exec(`DELETE FROM sales WHERE id='${id(42)}'; UPDATE apartments SET status='sold' WHERE id='${id(32)}';
      INSERT INTO sales VALUES ('${id(43)}','${id(1)}','${id(12)}','${id(32)}','${id(21)}','active',3);
      DELETE FROM sales WHERE id='${id(43)}';`);
    assert.equal((await db.query<{ status: string }>("SELECT status FROM apartments WHERE id=$1", [id(32)])).rows[0]?.status, "sold");
  } finally { await db.close(); }
});
test("repeatable migration preserves historical rows and VPS fallback reuses cancelled number 1", async () => {
  const db = await fixture();
  try {
    const before = (await db.query("SELECT * FROM sales ORDER BY id")).rows;
    await db.exec(sql);
    assert.deepEqual((await db.query("SELECT * FROM sales ORDER BY id")).rows, before);
    await db.exec(`DROP TRIGGER trg_assign_sale_number ON sales;
      CREATE TRIGGER trg_assign_sale_number BEFORE INSERT ON sales FOR EACH ROW EXECUTE FUNCTION trg_auto_sale_number();
      UPDATE sales SET status='cancelled' WHERE id='${id(41)}';
      INSERT INTO sales VALUES ('${id(43)}',NULL,'${id(13)}',NULL,'${id(23)}','active',NULL);`);
    assert.equal((await db.query<{ sale_number: number }>("SELECT sale_number FROM sales WHERE id=$1", [id(43)])).rows[0]?.sale_number, 1);
  } finally { await db.close(); }
});

test("every block numbers its own contracts from 1, even when another block of the company uses 1", async () => {
  const db = await fixture();
  try {
    await db.exec(`INSERT INTO sales VALUES ('${id(43)}',NULL,'${id(13)}',NULL,'${id(23)}','active',NULL),
      ('${id(44)}',NULL,'${id(11)}',NULL,'${id(23)}','active',NULL),
      ('${id(45)}',NULL,'${id(13)}',NULL,'${id(23)}','active',NULL);`);
    const rows = (await db.query<{ id: string; sale_number: number }>("SELECT id, sale_number FROM sales WHERE id IN ($1,$2,$3) ORDER BY id", [id(43), id(44), id(45)])).rows;
    assert.deepEqual(rows.map((r) => r.sale_number), [1, 2, 2]);
  } finally { await db.close(); }
});
test("a cancelled contract frees its number inside the same block", async () => {
  const db = await fixture();
  try {
    await db.exec(`UPDATE sales SET status='cancelled' WHERE id='${id(41)}';
      INSERT INTO sales VALUES ('${id(43)}',NULL,'${id(11)}',NULL,'${id(23)}','active',NULL);`);
    assert.equal((await db.query<{ sale_number: number }>("SELECT sale_number FROM sales WHERE id=$1", [id(43)])).rows[0]?.sale_number, 1);
  } finally { await db.close(); }
});

test("cancelled archive permits own company only, preserves history on customer deletion and installs repeatedly", async () => {
  const db = await fixture();
  const archive = readFileSync(new URL("./vps-cancelled-contracts-archive-sync.sql", import.meta.url), "utf8");
  try {
    await db.exec(`CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '${id(1)}'::uuid $$;
      CREATE FUNCTION public.user_company_id(uuid) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT $1 $$;
      CREATE FUNCTION public.user_can_access_project(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $2='${id(11)}'::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;`);
    await db.exec(archive);
    await db.exec(archive);
    await db.exec(`INSERT INTO cancelled_contracts(id,company_id,project_id,customer_id,customer_name) VALUES
      ('${id(51)}','${id(1)}','${id(11)}','${id(21)}','Test customer'),
      ('${id(52)}','${id(2)}','${id(12)}','${id(22)}','Other tenant');
      SET ROLE authenticated;`);
    assert.deepEqual((await db.query("SELECT id FROM cancelled_contracts")).rows, [{ id: id(51) }]);
    await assert.rejects(db.exec(`INSERT INTO cancelled_contracts(company_id,project_id) VALUES ('${id(2)}','${id(12)}');`));
    await assert.rejects(db.exec(`INSERT INTO cancelled_contracts(company_id,project_id) VALUES ('${id(1)}','${id(13)}');`));
    await db.exec(`RESET ROLE; DELETE FROM customers WHERE id='${id(21)}';`);
    assert.deepEqual((await db.query("SELECT customer_name,customer_id FROM cancelled_contracts WHERE id=$1", [id(51)])).rows[0], { customer_name: "Test customer", customer_id: null });
  } finally { await db.close(); }
});