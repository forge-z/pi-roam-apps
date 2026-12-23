import type { Plan, Change } from "./contract.ts";
export function ongoing(p: Plan) {
  return (
    p.status === "active" || p.status === "paused" || p.status === "blocked"
  );
}
// The first unfinished step is the cursor. Only a successful advance moves it.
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
