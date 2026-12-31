import type { Plan, Change, Lane, Move } from "./contract.ts";
export function ongoing(p: Plan) {
  return (
    p.status === "active" || p.status === "paused" || p.status === "blocked"
  );
}
// The first unfinished step is the cursor. Agents advance one step at a time.
export function change(
  plan: Plan,
  input: Change,
): { message: string; plan: Plan } {
  const keep = (message: string) => ({ message, plan });
  const { action, revision } = input;
  if (action === "get") return keep("Current checkpoint");
  if ((revision ?? 0) !== plan.revision)
    return keep("Stale revision. Review the current checkpoint.");
  const note = input.note?.trim() ?? "";
  const save = (patch: Partial<Plan>) => ({
    message: "Saved",
    plan: { ...plan, note, ...patch, revision: plan.revision + 1 },
  });
  if (action === "start") {
    if (ongoing(plan)) return keep("Finish or cancel the current task first.");
    const goal = input.goal?.trim(),
      steps = input.steps?.map((x) => x.trim());
    if (!goal || !steps?.length || steps.some((s) => !s))
      return keep("Provide a goal and non-empty steps.");
    return save({ goal, steps, done: 0, status: "active" });
  }
  if (!ongoing(plan)) return keep("No task in progress.");
  if (input.goal || input.steps)
    return keep("Only start accepts a goal or steps.");
  if (action === "cancel") return save({ status: "cancelled" });
  if (action === "resume" && plan.status !== "active")
    return save({ status: "active", note: note || plan.note });
  if (plan.status !== "active") return keep("Resume the task first.");
  if (action === "pause")
    return save({ status: "paused", note: note || plan.note });
  if (action === "block")
    return note
      ? save({ status: "blocked" })
      : keep("Describe the blocker in note.");
  if (action !== "advance") return keep("Task already active.");
  const done = plan.done + 1;
  return save({
    done,
    status: done === plan.steps.length ? "completed" : "active",
  });
}

// No parallel state: the same ordered steps drive the list, board and agent.
export function lane(plan: Plan, index: number): Lane {
  if (index < plan.done) return "done";
  return index === plan.done && ongoing(plan) ? "doing" : "todo";
}

export function canMove(plan: Plan, index: number, to: Lane) {
  if (
    plan.status !== "active" ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= plan.steps.length
  )
    return false;
  const from = lane(plan, index);
  if (from === to) return false;
  // An active list must always have one current step. Defer only if
  // another unfinished step can take its place.
  if (to === "todo") return from === "done" || index + 1 < plan.steps.length;
  return to === "doing" || to === "done";
}

export function move(plan: Plan, { index, revision, to }: Move) {
  if (revision !== plan.revision)
    return { message: "Stale revision. Review the current checkpoint.", plan };
  if (!canMove(plan, index, to))
    return { message: "Cannot move this step. Review the current task.", plan };

  const steps = [...plan.steps];
  const [card] = steps.splice(index, 1);
  // Remove just this card from the completed prefix, then insert at the
  // boundary (current or newly finished) or the back of the queue.
  let done = plan.done - Number(index < plan.done);
  steps.splice(to === "todo" ? steps.length : done, 0, card!);
  if (to === "done") done++;
  const next: Plan = {
    ...plan,
    steps,
    done,
    status: done === steps.length ? "completed" : "active",
    // Reserve a revision gap so a manual edit cannot be mistaken for an
    // approved agent's single advance, even when the step order is unchanged.
    revision: revision + 2,
  };
  return { message: "Saved", plan: next };
}
