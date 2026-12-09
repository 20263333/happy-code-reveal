import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeAllowedPages } from "./app-pages";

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

describe("construction and repayment preserve their source page access", () => {
  it("construction inherits projects but respects projects denial", () => {
    assert.equal(computeAllowedPages("sales").has("/construction"), true);
    assert.equal(computeAllowedPages("sales", [], ["/projects"]).has("/construction"), false);
  });
  it("repayment inherits payments but respects payments denial", () => {
    assert.equal(computeAllowedPages("sales").has("/repayment"), true);
    assert.equal(computeAllowedPages("sales", [], ["/payments"]).has("/repayment"), false);
  });
  it("separate denials remain effective and no access is added without the source", () => {
    assert.equal(computeAllowedPages("accounting").has("/repayment"), false);
    assert.equal(computeAllowedPages("sales", [], ["/construction", "/repayment"]).has("/construction"), false);
    assert.equal(computeAllowedPages("sales", [], ["/construction", "/repayment"]).has("/repayment"), false);
  });
});