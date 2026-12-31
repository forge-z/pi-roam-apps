import test from "node:test";
import assert from "node:assert/strict";
import { empty, lanes } from "./contract.ts";
import { change, lane, move } from "./core.ts";

const active = (steps = ["A", "B", "C", "D"]) =>
  change(empty, { action: "start", goal: "Sample", steps, note: "Context" })
    .plan;
const edit = (plan, index, to) =>
  move(plan, { index, to, revision: plan.revision });

test("all six lane changes keep the checklist and its one current step in sync", () => {
  let p = active();
  const check = (index, to, expected, order) => {
    const before = structuredClone(p);
    const next = edit(p, index, to);
    assert.equal(next.message, "Saved");
    assert.deepEqual(p, before);
    p = next.plan;
    assert.equal(p.note, "Context");
    assert.equal(p.steps.join(""), order);
    assert.equal(p.done, expected);
    assert.equal(p.steps[p.done], order[expected]);
    assert.deepEqual(
      p.steps.map((_, i) => lane(p, i)),
      p.steps.map((_, i) =>
        i < expected ? "done" : i === expected ? "doing" : "todo",
      ),
    );
  };
  check(2, "doing", 0, "CABD");
  check(0, "todo", 0, "ABDC");
  check(2, "done", 1, "DABC"); // finish D, not A or B
  check(1, "done", 2, "DABC");
  check(0, "doing", 1, "ADBC");
  check(0, "todo", 0, "DBCA");
  const advanced = change(p, { action: "advance", revision: p.revision }).plan;
  assert.equal(advanced.steps[advanced.done], "B");
});

test("a manual completion never looks like an approved agent advance, including the last step", () => {
  for (const steps of [["A"], ["A", "B"], ["A", "A"]]) {
    const before = active(steps);
    const manual = edit(before, 0, "done").plan;
    const agent = change(before, {
      action: "advance",
      revision: before.revision,
    }).plan;
    assert.deepEqual(manual.steps, agent.steps);
    assert.equal(manual.done, agent.done);
    assert.equal(manual.status, agent.status);
    assert.equal(manual.revision, before.revision + 2);
    assert.equal(agent.revision, before.revision + 1);
    assert.match(
      move(agent, { revision: before.revision, index: 0, to: "done" }).message,
      /Stale/,
    );
    assert.match(
      change(manual, { action: "advance", revision: before.revision }).message,
      /Stale/,
    );
  }
});

test("positions, not labels, identify duplicate cards, even at the step limit", () => {
  const steps = Array.from({ length: 20 }, (_, i) =>
    i % 2 ? "Repeat" : `Step ${i}`,
  );
  const p = active(steps);
  const next = edit(p, 19, "doing").plan;
  assert.deepEqual(next.steps, ["Repeat", ...steps.slice(0, 19)]);
  assert.equal(next.steps.length, 20);
  assert.equal(next.done, 0);
});

test("invalid, same-lane, frozen, empty and final plans cannot be moved or implicitly resumed", () => {
  const p = active();
  const only = active(["Single"]);
  for (const index of [-1, 0.5, NaN, 4, 20])
    assert.equal(edit(p, index, "done").plan, p);
  assert.equal(edit(p, 0, "unknown").plan, p);
  assert.equal(edit(p, 0, "doing").plan, p);
  assert.equal(edit(only, 0, "todo").plan, only);
  const cancelled = change(p, { action: "cancel", revision: p.revision }).plan;
  assert.equal(lane(cancelled, 0), "todo");
  for (const frozen of [
    empty,
    cancelled,
    edit(only, 0, "done").plan,
    ...["pause", "block"].map(
      (action) =>
        change(p, { action, revision: p.revision, note: "Wait" }).plan,
    ),
  ]) {
    for (const to of lanes) assert.equal(edit(frozen, 0, to).plan, frozen);
  }
});
