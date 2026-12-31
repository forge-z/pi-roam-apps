import test from "node:test";
import assert from "node:assert/strict";
import { lastSpeed } from "./speed.ts";
const entry = (...model) => ({ kind: "entry", entry: { model } });
const assistant = {
  role: "assistant",
  durationMs: 2500,
  usage: { input: 5000, output: 120, reasoning: 40 },
  stopReason: "stop",
};
const speedWithHistory = (latest) => lastSpeed([entry(assistant), latest]);
test("only output is counted, including reasoning exactly once", () => {
  assert.equal(speedWithHistory(entry({ role: "toolResult" })), 48);
  const faster = { ...assistant, durationMs: 1000 };
  assert.equal(lastSpeed([entry(assistant, faster)]), 120);
});
test("no stale value across gaps, aborts or missing measurements", () => {
  assert.equal(lastSpeed([]), undefined);
  assert.equal(speedWithHistory({ kind: "gap" }), undefined);
  for (const override of [
    { durationMs: 0 },
    { durationMs: undefined },
    { durationMs: -1 },
    { durationMs: Infinity },
    { usage: { output: 0 } },
    { usage: { output: Infinity } },
    { usage: undefined },
    { stopReason: "error" },
    { stopReason: "aborted" },
    { stopReason: "deferred" },
  ]) {
    const latest = entry({ ...assistant, ...override });
    assert.equal(speedWithHistory(latest), undefined);
  }
});
