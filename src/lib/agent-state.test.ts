import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { AGENT_STATES, agentStateFor, type AgentActivity, type AgentState } from "./agent-state";

describe("nine mascot states reflect chat activity", () => {
  const cases: [AgentState, AgentActivity][] = [
    ["idle", {}],
    ["looking", { focused: true }],
    ["scanning", { sending: true, sendingImage: true }],
    ["thinking", { sending: true }],
    ["speaking", { reaction: "speaking" }],
    ["listening", { recording: true }],
    ["happy", { reaction: "happy" }],
    ["sleep", { sleeping: true }],
    ["processing", { transcribing: true }],
  ];
  for (const [state, activity] of cases)
    test(state, () => assert.equal(agentStateFor(activity), state));
  test("all nine uploaded states are covered", () =>
    assert.deepEqual(
      cases.map(([state]) => state),
      [...AGENT_STATES],
    ));
  test("actual work takes priority over a happy reaction or sleep", () => {
    assert.equal(agentStateFor({ sending: true, reaction: "happy", sleeping: true }), "thinking");
    assert.equal(agentStateFor({ recording: true, focused: true, sleeping: true }), "listening");
  });
  test("sleep after inactivity also applies to an untouched focused composer", () => {
    assert.equal(agentStateFor({ focused: true, sleeping: true }), "sleep");
  });
  test("preparing photos scans; confirmation and loading process", () => {
    assert.equal(agentStateFor({ preparingImage: true }), "scanning");
    for (const activity of [{ resolving: true }, { fetching: true }, { clearing: true }])
      assert.equal(agentStateFor(activity), "processing");
  });
});
