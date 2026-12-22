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
test("only output is counted, including reasoning exactly once", () => {
  assert.equal(
    lastSpeed([entry(assistant), entry({ role: "toolResult" })]),
    48,
  );
  assert.equal(
    lastSpeed([entry(assistant, { ...assistant, durationMs: 1000 })]),
    120,
  );
});
test("no stale value across gaps, aborts or missing measurements", () => {
  assert.equal(lastSpeed([]), undefined);
  assert.equal(lastSpeed([entry(assistant), { kind: "gap" }]), undefined);
  for (const override of [
    { durationMs: 0 },
    { durationMs: undefined },
    { durationMs: -1 },
    { durationMs: Infinity },
    { usage: { output: 0 } },
    { stopReason: "error" },
    { stopReason: "aborted" },
  ])
    assert.equal(
      lastSpeed([entry(assistant), entry({ ...assistant, ...override })]),
      undefined,
    );
});
