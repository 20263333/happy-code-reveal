import { test } from "node:test";
import assert from "node:assert/strict";
import { dispatchArchivedSms } from "./sms-archive.server";
import type { SmsResult } from "./sms-core.server";

const cfg = { login: "test", token: "fictional", sender: "TEST" };
const meta = { company_id: "company-test", stage: "manual" };
const success: SmsResult = { ok: true, msgId: "test-1", txnId: "txn-test", raw: "" };

function storage(insertFails = false, updateFails = false) {
  const records: Record<string, unknown>[] = [];
  const events: string[] = [];
  return { records, events, client: {
    from(table: string) {
      assert.equal(table, "sms_logs");
      return {
        async insert(row: Record<string, unknown>) {
          events.push("save");
          if (!insertFails) records.push(row);
          return { error: insertFails ? { code: "TEST" } : null };
        },
        update(values: Record<string, unknown>) {
          const filters = new Map<string, unknown>();
          const chain = {
            eq(key: string, value: unknown) { filters.set(key, value); return chain; },
            then(resolve: (value: { error: { code: string } | null }) => unknown) {
              events.push("update");
              for (const row of records) {
                if (!updateFails && row['id'] === filters.get("id") && row['company_id'] === filters.get("company_id")) Object.assign(row, values);
              }
              return Promise.resolve(resolve({ error: updateFails ? { code: "TEST" } : null }));
            },
          };
          return chain;
        },
      };
    },
  } };
}

test("each customer SMS is automatically saved with phone, text, company and result before sending", async () => {
  const db = storage();
  for (const message of ["Пардохти муштарӣ қабул шуд", "Ёдоварии пардохт"]) {
    const result = await dispatchArchivedSms(db.client, cfg, "992900000000", message, meta, async () => { db.events.push("send"); return success; });
    assert.equal(result.ok, true);
  }
  assert.equal(db.records.length, 2);
  assert.deepEqual(db.events, ["save", "send", "update", "save", "send", "update"]);
  assert.deepEqual(db.records.map(r => [r['company_id'], r['customer_phone'], r['message'], r['status']]), [
    ["company-test", "992900000000", "Пардохти муштарӣ қабул шуд", "sent"],
    ["company-test", "992900000000", "Ёдоварии пардохт", "sent"],
  ]);
});

test("failed provider sends remain in the archive with the failure result", async () => {
  const db = storage();
  const result = await dispatchArchivedSms(db.client, cfg, "992900000000", "Test", meta, async () => ({ ok: false, error: "Provider rejected" }));
  assert.equal(result.ok, false);
  assert.equal(db.records[0]?.['status'], "failed");
  assert.equal(db.records[0]?.['error'], "Provider rejected");
});

test("an archive insertion failure prevents an unrecorded SMS", async () => {
  const db = storage(true);
  let calls = 0;
  const result = await dispatchArchivedSms(db.client, cfg, "992900000000", "Test", meta, async () => { calls++; return success; });
  assert.equal(result.ok, false);
  assert.equal(calls, 0);
});

test("an archive result update failure retains the message and never repeats a send", async () => {
  const db = storage(false, true);
  let calls = 0;
  const result = await dispatchArchivedSms(db.client, cfg, "992900000000", "Test", meta, async () => { calls++; return success; });
  assert.equal(result.ok, false);
  assert.equal(calls, 1);
  assert.equal(db.records[0]?.['message'], "Test");
  assert.equal(db.records[0]?.['status'], "pending");
});