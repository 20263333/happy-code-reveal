import { it } from "node:test";
import assert from "node:assert/strict";
import {
  elementInput,
  sumVolume,
  volumeReadiness,
  deviation,
  delivered,
  floorAccrual,
  drawingLabels,
  trackedStatus,
  rebarTonnes,
  type ElementRecord,
} from "./construction-detail";
const project_id = "11111111-1111-4111-8111-111111111111";
const row: ElementRecord = {
  project_id,
  element_key: "0:m1",
  level: 0,
  kind: "columns",
  label: "К-1",
  axes: "А/1",
  concrete: 4,
  rebar: 0.2,
  status: "done",
  note: "",
};
it("each element status and quantities belong to its own level", () => {
  assert.equal(elementInput.safeParse({ ...row, level: 1 }).success, false);
  assert.equal(elementInput.safeParse(row).success, true);
});
it("readiness uses completed concrete volume, not a count of elements", () => {
  assert.equal(
    volumeReadiness([row, { ...row, element_key: "0:m2", concrete: 6, status: "ahead" }]),
    40,
  );
});
it("missing volume stays unavailable instead of becoming zero", () => {
  assert.deepEqual(sumVolume([{ concrete: null, rebar: 0 }], "concrete"), {
    value: null,
    missing: 1,
  });
  assert.equal(volumeReadiness([{ ...row, concrete: null }]), null);
});
it("delivery comparison keeps a recorded zero and distinguishes missing data", () => {
  assert.equal(deviation(10, 8)?.percent, -20);
  assert.equal(deviation(null, 8), null);
  assert.equal(deviation(0, 8)?.percent, null);
});
it("deliveries are counted only on their own floor and material", () => {
  const base = {
    id: "a",
    project_id,
    delivery_date: "2026-12-11",
    document: "1",
    supplier: "",
    note: "",
    unit_price: 0,
    post_to_warehouse: false,
    warehouse_receipt_id: null,
  };
  assert.equal(
    delivered(
      [
        { ...base, level: 0, material: "concrete", quantity: 7 },
        { ...base, level: 1, material: "concrete", quantity: 12 },
        { ...base, level: 0, material: "rebar", quantity: 2 },
      ],
      0,
      "concrete",
    ),
    7,
  );
});
it("brigade accrual uses completed volume times floor rate, with independent payouts", () => {
  const result = floorAccrual(
    [row, { ...row, level: 1, concrete: 20 }],
    { project_id, level: 0, concrete_rate: 0, rebar_rate: 0, labour_rate: 150, brigade: "А" },
    [
      {
        id: "1",
        project_id,
        level: 0,
        amount: 200,
        payment_date: "2026-12-11",
        note: "",
        post_to_cash: false,
        expense_id: null,
        cash_operation_id: null,
      },
    ],
    0,
  );
  assert.deepEqual(result, { accrued: 600, paid: 200, balance: 400 });
});
it("removing a 3D mark does not leave a stale completed status", () => {
  assert.equal(trackedStatus(row, {}), "ahead");
  assert.equal(trackedStatus({ ...row, status: "work" }, { "0:m1": "2026-12-11" }), "done");
});
it("PDF mark extraction keeps unique named marks for review", () => {
  assert.deepEqual(drawingLabels("КМ-1 КМ-1 ДЖ–2 Р-3"), ["КМ-1", "ДЖ-2", "Р-3"]);
});

it("rebar weight follows 0.006165 × d² kg per metre", () => {
  // Ø12: 0.888 kg/m × 6 m × 100 bars = 532.7 kg
  assert.equal(rebarTonnes([{ diameter: 12, length: 6, count: 100 }]), 0.533);
  assert.equal(rebarTonnes([{ diameter: 0, length: 6, count: 100 }]), 0);
});
