import { test } from "node:test";
import assert from "node:assert/strict";
import { newYearProgress } from "./new-year";

test("keeps 6 before December and starts with 7 underneath", () => {
  assert.equal(newYearProgress(Date.parse("2026-11-30T23:59:59+05:00")), 0);
});
test("gradually moves 7 into place during December", () => {
  assert.equal(newYearProgress(Date.parse("2026-12-16T12:00:00+05:00")), 0.5);
});
test("finishes exactly at local New Year, not UTC midnight", () => {
  assert.ok(newYearProgress(Date.parse("2026-12-31T23:59:59+05:00")) < 1);
  assert.equal(newYearProgress(Date.parse("2026-12-31T19:00:00Z")), 1);
  assert.equal(newYearProgress(Date.parse("2027-02-01T00:00:00+05:00")), 1);
});
