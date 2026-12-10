import { test } from "node:test";
import assert from "node:assert/strict";
import { assertReusableAccount, isCompanyOwner } from "./account-guard.server";

type Rows = Record<string, Record<string, unknown>[]>;
/** A tiny stand-in for the database client: equality filters over in-memory rows. */
function fakeAdmin(rows: Rows) {
  return {
    from(table: string) {
      let list = [...(rows[table] ?? [])];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => { list = list.filter(row => row[column] === value); return query; },
        limit: () => Promise.resolve({ data: list }),
        maybeSingle: () => Promise.resolve({ data: list[0] ?? null }),
      };
      return query;
    },
  };
}

const base: Rows = {
  profiles: [{ id: "staff", company_id: "c1" }, { id: "stranger", company_id: "c2" }, { id: "loose", company_id: null }, { id: "boss", company_id: "c1" }],
  companies: [{ id: "c1", owner_user_id: "boss" }],
  user_roles: [{ user_id: "boss", role: "owner" }],
  platform_admins: [],
};

test("an existing account is reused only when it is an ordinary member of the same company", async () => {
  await assertReusableAccount(fakeAdmin(base), "staff", "c1");
  await assert.rejects(assertReusableAccount(fakeAdmin(base), "stranger", "c1"));
  await assert.rejects(assertReusableAccount(fakeAdmin(base), "loose", "c1"));
  await assert.rejects(assertReusableAccount(fakeAdmin(base), "boss", "c1"));
});

test("an owner is the owner only of their own company", async () => {
  assert.equal(await isCompanyOwner(fakeAdmin(base), "boss", "c1"), true);
  assert.equal(await isCompanyOwner(fakeAdmin(base), "boss", "c2"), false);
  assert.equal(await isCompanyOwner(fakeAdmin(base), "staff", "c1"), false);
});
