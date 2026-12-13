import { test } from "node:test";
import assert from "node:assert/strict";
import { welcomeText, welcomeKey, claimWelcome, welcomeVoice, WELCOME_VOICES, WELCOME_VOICES_APPROVED, canSetWelcomeGender } from "./ai-welcome";

test("greets the signed-in person's name, not a fixed example", () => {
  assert.equal(welcomeText("Алӣ Алиев"), "Хуш омадед, Алӣ!");
  assert.equal(welcomeText("Саодат Саидова"), "Хуш омадед, Саодат!");
});
test("missing name never invents a user", () => {
  assert.equal(welcomeText(null), null);
  assert.equal(welcomeText("  "), null);
});
test("female employee gets the female voice", () => {
  assert.equal(welcomeVoice("female"), WELCOME_VOICES.female);
  assert.notEqual(welcomeVoice("female"), WELCOME_VOICES.male);
});
test("male employee gets the male voice", () => {
  assert.equal(welcomeVoice("male"), WELCOME_VOICES.male);
  assert.notEqual(welcomeVoice("male"), WELCOME_VOICES.female);
});
test("missing gender is not inferred from a name or silently defaulted", () => {
  for (const value of [undefined, null, "", "Алӣ", "Саодат"]) assert.equal(welcomeVoice(value), null);
});
test("owner can set only their own company's employee voice", () => {
  assert.equal(canSetWelcomeGender(true, "company-a", "company-a"), true);
  assert.equal(canSetWelcomeGender(false, "company-a", "company-a"), false);
  assert.equal(canSetWelcomeGender(true, "company-a", "company-b"), false);
  assert.equal(canSetWelcomeGender(true, null, null), false);
});
test("candidate voices remain unapproved until the owner hears them", () => {
  assert.equal(WELCOME_VOICES_APPROVED, false);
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