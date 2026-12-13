import { test } from "node:test";
import assert from "node:assert/strict";
import { welcomeText, welcomeKey, claimWelcome } from "./ai-welcome";

test("greets the signed-in person's name, not a fixed example", () => {
  assert.equal(welcomeText("Алӣ Алиев"), "Хуш омадед, Алӣ!");
  assert.equal(welcomeText("Саодат Саидова"), "Хуш омадед, Саодат!");
});
test("missing name never invents a user", () => {
  assert.equal(welcomeText(null), null);
  assert.equal(welcomeText("  "), null);
});
test("same sign-in is greeted once across reload and page navigation", () => {
  const values = new Map<string, string>();
  const storage = { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v); } };
  const key = welcomeKey("user-a", "2026-12-13T22:00:00Z");
  assert.equal(claimWelcome(storage, key), true);
  assert.equal(claimWelcome(storage, key), false);
  assert.equal(claimWelcome(storage, welcomeKey("user-a", "2026-12-13T23:00:00Z")), true);
  assert.equal(claimWelcome(storage, welcomeKey("user-b", "2026-12-13T22:00:00Z")), true);
});