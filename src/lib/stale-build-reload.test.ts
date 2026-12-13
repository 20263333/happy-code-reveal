import { test } from "node:test";
import assert from "node:assert/strict";
import { mayReloadForStaleBuild, STALE_RELOAD_COOLDOWN_MS } from "./stale-build-reload";

test("reloads the first time an outdated file is missing after a server update", () => {
  assert.equal(mayReloadForStaleBuild(null, 1_000_000), true);
});

test("does not reload again within a minute, so an outage cannot loop", () => {
  assert.equal(mayReloadForStaleBuild(1_000_000, 1_000_000 + STALE_RELOAD_COOLDOWN_MS), false);
  assert.equal(mayReloadForStaleBuild(1_000_000, 1_000_000 + STALE_RELOAD_COOLDOWN_MS + 1), true);
});
