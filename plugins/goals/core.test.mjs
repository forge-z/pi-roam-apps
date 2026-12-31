import test from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  finalEvent,
  limit,
  settle,
  instruction,
  attention,
  verify,
  validObjective,
} from "./core.ts";
const plan = {
  id: "test",
  revision: 1,
  goal: "Example",
  steps: ["One", "Two"],
  done: 0,
  status: "active",
};
const afterFirst = () => ({ ...plan, done: 1, revision: 2 });
const completed = () => ({
  ...plan,
  done: 2,
  revision: 3,
  status: "completed",
});
const run = (start = plan) => ({
  plan: start,
  limits: { ...defaults, turns: 6 },
  used: 1,
  spent: 0,
  deadline: 50,
  status: "Active",
  strikes: 0,
  reason: "",
});
const signal = { event: "continue", tokens: 120, head: "a" };
const stopped = { ...signal, event: "stop" };
const at = (n) => new Date(n).toISOString();
test("a revision alone is not progress; advancing resets strikes", () => {
  const r = run();
  settle(r, plan, signal, 1);
  assert.equal(r.strikes, 1);
  settle(r, afterFirst(), signal, 1);
  assert.equal(r.strikes, 0);
  assert.equal(r.spent, 240);
  settle(r, completed(), stopped, 1);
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
  settle(r, { ...plan, status: "blocked", revision: 2 }, stopped, 1);
  assert.equal(r.status, "Blocked");
  assert.match(r.reason, /blocker in Tasks/);
  assert.equal(r.plan.done, 0);
  const jump = run();
  settle(jump, completed(), stopped, 1);
  assert.equal(jump.status, "Blocked");
});
test("checkpoint instruction selects the next step, excludes note and warns after a stall", () => {
  const p = { ...afterFirst(), note: "private fixture" };
  assert.match(instruction(p), /step 2 of 2/);
  assert.doesNotMatch(instruction(p), /private fixture|Do not repeat it/);
  assert.match(instruction(p, true), /Do not repeat it/);
  assert.match(instruction(p), /action "block"/);
});
test("missing or interrupted replies cannot confirm completion or qualify for a notice", () => {
  const text = "GOALS_CONTINUE";
  assert.equal(finalEvent({ stopReason: "stop", text }), "continue");
  assert.equal(finalEvent({ stopReason: "stop", text: "Done" }), "stop");
  const reasons = [undefined, "aborted", "error", "toolUse", "length"];
  for (const stopReason of reasons) {
    const event = finalEvent(stopReason && { stopReason, text });
    assert.equal(event, "changed");
    const r = run(afterFirst());
    settle(r, completed(), { ...signal, event }, 1);
    assert.equal(r.status, "Blocked");
    assert.match(r.reason, /interrupted/);
  }
});

test("objective criteria and deadline are required and bounded", () => {
  const valid = { criterion: "Both samples pass", due: at(86400000) };
  assert.equal(validObjective(valid, 0), true);
  for (const due of [
    at(0),
    at(-1),
    at(86400001),
    "tomorrow",
    "2027-02-30T00:00:00.000Z",
  ])
    assert.equal(validObjective({ ...valid, due }, 0), false);
  for (const criterion of [" ", "...", "\nTest"])
    assert.equal(validObjective({ ...valid, criterion }, 0), false);
});

test("a completed cursor is only a report; verification is explicit, single-use and tracks lateness", () => {
  const due = at(80);
  const reviewed = () => ({
    ...run(afterFirst()),
    objective: { criterion: "Both samples pass", due },
  });
  const evidence = { source: "Local checks", finding: "Both passed" };
  const next = completed();
  const r = reviewed();
  assert.equal(verify(r, evidence, 2), false);
  assert.deepEqual(attention(r, 2), {
    due,
    outcome: "Pending",
    overdue: false,
  });
  settle(r, next, signal, 3);
  assert.equal(r.status, "Unverified");
  assert.equal(verify(r, { ...evidence, finding: " " }, 4), false);
  assert.deepEqual(attention(r, 80), {
    due,
    outcome: "Unverified",
    overdue: true,
  });
  assert.equal(verify(r, evidence, 81), true);
  assert.equal(verify(r, { ...evidence, source: "Replacement" }, 82), false);
  assert.deepEqual(r.objective.evidence, evidence);
  assert.deepEqual(attention(r, 82), {
    due,
    outcome: "Verified",
    overdue: true,
  });
  const early = reviewed();
  settle(early, next, signal, 3);
  verify(early, evidence, 4);
  assert.equal(attention(early, 82).overdue, false);
  const interrupted = reviewed();
  settle(interrupted, next, { ...signal, event: "changed" }, 3);
  assert.equal(verify(interrupted, evidence, 4), false);
  assert.deepEqual(attention(interrupted, 80), {
    due,
    outcome: "Unknown",
    overdue: true,
  });
  assert.equal(attention(reviewed(), 50).outcome, "Unknown");
  assert.equal(attention(run(), 50), null);
});
test("an unchanged completed checklist cannot unlock owner verification", () => {
  const r = {
    ...run(completed()),
    objective: { criterion: "Both pass", due: at(50) },
  };
  settle(r, completed(), stopped, 1);
  assert.equal(r.status, "Blocked");
  assert.equal(r.reason, "No matching final step");
});
test("late settlement and non-final signals cannot unlock verification", () => {
  for (const [event, now] of [
    ["stop", 50],
    ["idle", 1],
    ["sent", 1],
  ]) {
    const r = {
      ...run(afterFirst()),
      objective: { criterion: "Both pass", due: at(50) },
    };
    settle(r, completed(), { ...signal, event }, now);
    assert.equal(attention(r, now).outcome, "Unknown");
    assert.ok(["Limited", "Blocked"].includes(r.status));
  }
});

test("an expired assessment cannot be disclosed or confirmed even before cleanup", () => {
  const r = {
    ...run(),
    status: "Unverified",
    objective: { criterion: "Both samples pass", due: at(10) },
  };
  const cutoff = 3600010;
  assert.equal(attention(r, cutoff - 1).overdue, true);
  assert.equal(attention(r, cutoff), null);
  assert.equal(
    verify(r, { source: "Sample", finding: "Passed" }, cutoff),
    false,
  );
  assert.equal(r.objective.evidence, undefined);
});
