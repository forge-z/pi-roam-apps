import test from "node:test";
import assert from "node:assert/strict";
import { change, move } from "../plugins/tasks/core.ts";
import { empty } from "../plugins/tasks/contract.ts";
import { settle } from "../plugins/goals/core.ts";

test("a manual Kanban move never satisfies a pending Goals advance", () => {
  for (const steps of [["Review"], ["Review", "Summarize"]]) {
    const plan = {
      ...change(empty, { action: "start", goal: "Review", steps }).plan,
      id: "example",
    };
    const { plan: next } = move(plan, {
      index: 0,
      revision: plan.revision,
      to: "done",
    });
    assert.equal(next.done, 1);
    const run = { status: "Active", plan, spent: 0 };
    settle(
      run,
      next,
      { tokens: 1, event: steps.length === 1 ? "stop" : "continue" },
      0,
    );
    assert.equal(run.status, "Blocked");
    assert.equal(run.reason, "Unexpected task revision");
  }
});
