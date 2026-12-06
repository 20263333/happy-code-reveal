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