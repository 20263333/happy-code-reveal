import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { APP_PAGES, computeAllowedPages } from "./app-pages";

describe("monitoring retains dashboard access when moved", () => {
  it("inherits sales dashboard access", () => {
    assert.equal(computeAllowedPages("sales").has("/monitoring"), true);
  });
  it("inherits an explicitly granted dashboard", () => {
    assert.equal(computeAllowedPages("accounting", ["/dashboard"]).has("/monitoring"), true);
  });
  it("does not grant monitoring to staff without dashboard access", () => {
    assert.equal(computeAllowedPages("construction").has("/monitoring"), false);
  });
  it("respects dashboard denial", () => {
    assert.equal(computeAllowedPages("sales", [], ["/dashboard"]).has("/monitoring"), false);
  });
  it("respects a separate monitoring denial", () => {
    assert.equal(computeAllowedPages("sales", [], ["/monitoring"]).has("/monitoring"), false);
  });
});

describe("construction preserves project access", () => {
  it("construction inherits projects but respects projects denial", () => {
    assert.equal(computeAllowedPages("sales").has("/construction"), true);
    assert.equal(computeAllowedPages("sales", [], ["/projects"]).has("/construction"), false);
    assert.equal(computeAllowedPages("sales", [], ["/construction"]).has("/construction"), false);
  });
});

it("removes the added repayment page while preserving original payments", () => {
  assert.equal(APP_PAGES.some(page => page.url === "/repayment"), false);
  assert.equal(APP_PAGES.some(page => page.url === "/payments"), true);
  assert.equal(computeAllowedPages("sales").has("/repayment"), false);
  assert.equal(computeAllowedPages("sales").has("/payments"), true);
});
