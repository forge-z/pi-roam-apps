import test from "node:test";
import assert from "node:assert/strict";
import { defaults, limit, settle, instruction } from "./core.ts";
const plan = {
  id: "test",
  revision: 1,
  goal: "Example",
  steps: ["One", "Two"],
  done: 0,
  status: "active",
};
const run = () => ({
  plan,
  limits: { ...defaults, turns: 6 },
  used: 1,
  spent: 0,
  deadline: 50,
  status: "Active",
  strikes: 0,
  reason: "",
});
const signal = { event: "continue", tokens: 120, head: "a" };
test("a revision alone is not progress; advancing resets strikes", () => {
  const r = run();
  settle(r, plan, signal, 1);
  assert.equal(r.strikes, 1);
  settle(r, { ...plan, done: 1, revision: 2 }, signal, 1);
  assert.equal(r.strikes, 0);
  assert.equal(r.spent, 240);
  settle(
    r,
    { ...plan, done: 2, revision: 3, status: "completed" },
    { ...signal, event: "stop" },
    1,
  );
  assert.equal(r.status, "Completed");
});
test("two turns with no completed step block further continuation", () => {
  const r = run();
  for (let i = 0; i < 2; i++) settle(r, plan, signal, 1);
  assert.equal(r.status, "Blocked");
  assert.equal(r.strikes, 2);
});
test("time, tokens and turn thresholds apply at the boundary", () => {
  const r = run();
  assert.ok(limit(r, 50));
  assert.ok(limit({ ...r, used: 6 }, 1));
  settle(r, plan, { ...signal, tokens: 60000 }, 1);
  assert.equal(r.status, "Limited");
});
test("pause never self-resumes; unknown, changed, blocked or interrupted work fails closed", () => {
  const paused = { ...run(), status: "Paused" };
  settle(paused, plan, signal, 1);
  assert.equal(paused.status, "Paused");
  for (const next of [
    null,
    { ...plan, revision: 2 },
    { ...plan, id: "other" },
    { ...plan, goal: "other" },
    { ...plan, steps: ["New"] },
    { ...plan, status: "blocked" },
  ]) {
    const r = run();
    settle(r, next, signal, 1);
    assert.equal(r.status, "Blocked");
  }
  for (const event of ["changed", "stop"]) {
    const r = run();
    settle(r, plan, { ...signal, event }, 1);
    assert.equal(r.status, "Blocked");
  }
});
test("a blocker preserves the cursor; a skipped step never qualifies as completion", () => {
  const r = run();
  const stopped = { ...signal, event: "stop" };
  settle(r, { ...plan, status: "blocked", revision: 2 }, stopped, 1);
  assert.equal(r.status, "Blocked");
  assert.match(r.reason, /blocker in Tasks/);
  assert.equal(r.plan.done, 0);
  const jump = run();
  settle(
    jump,
    { ...plan, status: "completed", revision: 3, done: 2 },
    stopped,
    1,
  );
  assert.equal(jump.status, "Blocked");
});
test("checkpoint instruction selects the next step, excludes note and warns after a stall", () => {
  const p = { ...plan, done: 1, revision: 2, note: "private fixture" };
  assert.match(instruction(p), /step 2 of 2/);
  assert.doesNotMatch(instruction(p), /private fixture|Do not repeat it/);
  assert.match(instruction(p, true), /Do not repeat it/);
  assert.match(instruction(p), /action "block"/);
});
