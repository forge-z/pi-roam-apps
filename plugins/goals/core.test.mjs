import test from "node:test";
import assert from "node:assert/strict";
import { defaults, limit, settle } from "./core.ts";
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
  for (let i = 0; i < 2; i++) settle(r, plan, signal, 1);
  assert.equal(r.strikes, 2);
  settle(r, { ...plan, done: 1, revision: 2 }, signal, 1);
  assert.equal(r.strikes, 0);
  assert.equal(r.spent, 360);
  settle(
    r,
    { ...plan, done: 2, revision: 3, status: "completed" },
    { ...signal, event: "stop" },
    1,
  );
  assert.equal(r.status, "Completed");
});
test("three turns with no completed step block further continuation", () => {
  const r = run();
  for (let i = 0; i < 3; i++) settle(r, plan, signal, 1);
  assert.equal(r.status, "Blocked");
  assert.equal(r.strikes, 3);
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
