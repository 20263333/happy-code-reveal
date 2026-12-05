import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const repair = readFileSync(new URL("./vps-payment-schedule-sync.sql", import.meta.url), "utf8");
const triggerSql = readFileSync(new URL("./vps-fix-full-payment-sales.sql", import.meta.url), "utf8").split("-- 3. Ҳамаи")[0];
const sale = "00000000-0000-0000-0000-000000000001";
const row = "00000000-0000-0000-0000-000000000002";

test("schedule repair adds nullable paid_date and preserves settled rows on repeat", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE public.payment_schedule(id uuid, amount numeric, paid_amount numeric, status text);
      INSERT INTO public.payment_schedule VALUES ('${row}', 13423, 13423, 'paid');`);
    const before = (await db.query("SELECT * FROM public.payment_schedule")).rows;
    await db.exec(repair);
    await db.exec(repair);
    assert.deepEqual((await db.query("SELECT id, amount, paid_amount, status FROM public.payment_schedule")).rows, before);
    assert.deepEqual((await db.query("SELECT paid_date FROM public.payment_schedule")).rows, [{ paid_date: null }]);
  } finally { await db.close(); }
});

test("installed VPS trigger accepts pending and confirmed 13423 payments with a schedule", async () => {
  const db = new PGlite();
  try {
    assert.ok(triggerSql);
    await db.exec(`
      CREATE TYPE public.sale_status AS ENUM ('active', 'completed', 'cancelled');
      CREATE TYPE public.apartment_status AS ENUM ('sold', 'installment');
      CREATE TABLE public.customers(id uuid PRIMARY KEY, status text);
      CREATE TABLE public.apartments(id uuid PRIMARY KEY, status apartment_status);
      CREATE TABLE public.sales(id uuid PRIMARY KEY, customer_id uuid, apartment_id uuid, full_price numeric, paid_amount numeric, status sale_status);
      CREATE TABLE public.payments(id uuid PRIMARY KEY, sale_id uuid, amount numeric, status text);
      CREATE TABLE public.payment_schedule(id uuid PRIMARY KEY, sale_id uuid, due_date date, amount numeric, paid_amount numeric, status text);
      INSERT INTO public.sales VALUES ('${sale}', NULL, NULL, 26846, 0, 'active');
      INSERT INTO public.payment_schedule VALUES ('${row}', '${sale}', '2026-12-05', 26846, 0, 'pending');
    `);
    await db.exec(repair);
    await db.exec(triggerSql);
    await db.exec(`INSERT INTO public.payments VALUES ('${row}', '${sale}', 13423, 'pending');`);
    assert.deepEqual((await db.query("SELECT paid_amount FROM public.sales")).rows, [{ paid_amount: '0' }]);
    await db.exec(`UPDATE public.payments SET status='confirmed' WHERE id='${row}';`);
    assert.deepEqual((await db.query("SELECT paid_amount FROM public.sales")).rows, [{ paid_amount: '13423' }]);
    assert.deepEqual((await db.query("SELECT status, paid_date FROM public.payment_schedule")).rows, [{ status: 'partial', paid_date: null }]);
    await db.exec(`UPDATE public.payments SET amount=26846 WHERE id='${row}';`);
    const result = (await db.query<{ status: string; paid_date: unknown }>("SELECT status, paid_date FROM public.payment_schedule")).rows[0];
    assert.equal(result?.status, 'paid');
    assert.ok(result?.paid_date);
  } finally { await db.close(); }
});