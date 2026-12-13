import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { persistSchemePins } from "./scheme-pins.server";

const pins = [{ slot: 0, x: 23, y: 68 }];
function client(result: { data: unknown; error: { message: string } | null }) {
  const filters: [string, string][] = [];
  let written: unknown;
  const query = {
    update(value: unknown) { written = value; return query; },
    eq(key: string, value: string) { filters.push([key, value]); return query; },
    select() { return query; },
    async maybeSingle() { return result; },
  };
  return {
    db: { from: () => query } as unknown as Pick<SupabaseClient, "from">,
    filters,
    written: () => written,
  };
}
test("kiosk saves exact coordinates only in the requested tenant block", async () => {
  const c = client({ data: { id: "block-a", scheme_pins: pins }, error: null });
  assert.deepEqual(await persistSchemePins(c.db, "block-a", pins, "company-a"), { ok: true, pins });
  assert.deepEqual(c.filters, [["id", "block-a"], ["company_id", "company-a"]]);
  assert.deepEqual(c.written(), { scheme_pins: pins });
});
test("a missing or inaccessible block is never reported as saved", async () => {
  const c = client({ data: null, error: null });
  await assert.rejects(persistSchemePins(c.db, "other-block", pins, "company-a"), /Схема сабт нашуд/);
});
test("a storage error reaches the editor instead of success", async () => {
  const c = client({ data: null, error: { message: "storage unavailable" } });
  await assert.rejects(persistSchemePins(c.db, "block-a", pins), /storage unavailable/);
});
test("authenticated writer keeps the caller's RLS client without a privileged fallback", async () => {
  const c = client({ data: { id: "block-a", scheme_pins: [] }, error: null });
  assert.deepEqual(await persistSchemePins(c.db, "block-a", []), { ok: true, pins: [] });
  assert.deepEqual(c.filters, [["id", "block-a"]]);
});