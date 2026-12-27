import { channel } from "node:diagnostics_channel";
import {
  ThingsList,
  withTicks,
  type Ctx,
  type PiRoamPrincipal,
  type SessionId,
} from "@earendil-works/pi-roam/v1";
import { requireAccess } from "./availability.ts";
import { Board } from "./contract.ts";
// Trusted, in-process integration. Use the person's own read grant. The attention feed never returns a note or checklist.
export function offerTasks() {
  const bus = channel("forge.tasks.attention.v1");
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
    const w = await found.list.watch(ctx);
    const rows = w.value.rows;
    await w.stop();
    // Proactive treats null as confirmed absence and forgets prior dismissals.
    if (attention && rows.length > 1) throw Error("Unavailable");
    if (rows.length !== 1) return null;
    await requireAccess(session, ctx);
    const id = rows[0]!.thing;
    const ref = withTicks(
      await ctx.get(Board.contract, {
        workspace: session,
        thing: id as import("@earendil-works/pi-roam/v1").IdOf<typeof Board>,
      }),
      "read",
    );
    if (!ref) throw Error("Unavailable");
    const plan = ref.plan.value;
    return {
      id,
      revision: plan.revision,
      done: plan.done,
      goal: plan.goal,
      steps: [...plan.steps],
      status: plan.status,
    };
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
  const offer = (q: unknown) => {
    const request = q as { offers?: unknown[] };
    if (Array.isArray(request?.offers)) request.offers.push(read);
  };
  bus.subscribe(offer);
  const goals = channel("forge.tasks.checklist.v1");
  const list = (q: unknown) => {
    const request = q as { offers?: unknown[] };
    if (Array.isArray(request?.offers)) request.offers.push(checklist);
  };
  goals.subscribe(list);
  return () => {
    bus.unsubscribe(offer);
    goals.unsubscribe(list);
  };
}
