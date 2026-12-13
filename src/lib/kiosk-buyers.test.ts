import { test } from "node:test";
import assert from "node:assert/strict";
import { withKioskBuyers } from "./kiosk-buyers";

test("sold apartment keeps its recorded status and shows its buyer", () => {
  assert.deepEqual(withKioskBuyers([{ id: "a", status: "sold" }],
    [{ apartment_id: "a", customer_id: "c", status: "active" }],
    [{ id: "c", fullname: "Саодат Апа" }]),
  [{ id: "a", status: "sold", customer_name: "Саодат Апа" }]);
});
test("cancelled history never supplies a buyer and another apartment stays free", () => {
  const rows = withKioskBuyers([{ id: "a" }, { id: "b" }],
    [{ apartment_id: "a", customer_id: "old", status: "cancelled" },
      { apartment_id: "a", customer_id: "new", status: "completed" }],
    [{ id: "old", fullname: "Old" }, { id: "new", fullname: "New" }]);
  assert.equal(rows[0]?.customer_name, "New");
  assert.equal(rows[1]?.customer_name, null);
});
test("newest live sale wins and missing buyer is not invented", () => {
  const sales = [
    { apartment_id: "a", customer_id: "missing", status: "active" },
    { apartment_id: "a", customer_id: "old", status: "completed" },
  ];
  assert.equal(withKioskBuyers([{ id: "a" }], sales, [{ id: "old", fullname: "Old" }])[0]?.customer_name, null);
});