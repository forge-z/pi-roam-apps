import { channel } from "node:diagnostics_channel";
import {
  ThingsList,
  idOf,
  until,
  withTicks,
  type Ctx,
  type PiRoamPrincipal,
  type SessionId,
} from "@earendil-works/pi-roam/v1";
import { requireAccess } from "./availability.ts";
import { Board } from "./contract.ts";
// Trusted, in-process integration. Use the person's own read grant. The attention feed never returns a note or checklist.
export function offerTasks() {
  async function checklist(
    session: SessionId,
    ctx: Ctx<PiRoamPrincipal>,
    attention = false,
  ) {
    if (ctx.principal?.kind !== "person") throw Error("Person required");
    const found = await ctx.get(ThingsList, {
      workspace: session,
      kind: Board.name,
      from: "here",
    });
    const { rows } = await until(found.list, () => true, ctx);
    // Proactive treats null as confirmed absence and forgets prior dismissals.
    if (attention && rows.length > 1) throw Error("Unavailable");
    if (rows.length !== 1) return null;
    await requireAccess(session, ctx);
    const id = idOf(Board, rows[0]!);
    if (!id) throw Error("Unavailable");
    const ref = withTicks(
      await ctx.get(Board.contract, {
        workspace: session,
        thing: id,
      }),
      "read",
    );
    if (!ref) throw Error("Unavailable");
    const { revision, done, goal, steps, status } = ref.plan.value;
    return { id, revision, done, goal, steps: [...steps], status };
  }
  async function read(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
    const plan = await checklist(session, ctx, true);
    if (!plan) return null;
    const { id } = plan;
    if (plan.status !== "active" && plan.status !== "blocked") return null;
    return {
      key: id + ":" + plan.revision,
      title: plan.goal,
      blocked: plan.status === "blocked",
    };
  }
  function serve(name: string, readPlan: typeof read | typeof checklist) {
    const bus = channel(name);
    const offer = (q: unknown) => {
      if (
        q &&
        typeof q === "object" &&
        "offers" in q &&
        Array.isArray(q.offers)
      )
        q.offers.push(readPlan);
    };
    bus.subscribe(offer);
    return () => bus.unsubscribe(offer);
  }
  const attention = serve("forge.tasks.attention.v1", read);
  const goals = serve("forge.tasks.checklist.v1", checklist);
  return () => {
    attention();
    goals();
  };
}
