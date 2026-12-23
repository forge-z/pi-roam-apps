import { channel } from "node:diagnostics_channel";
import {
  ThingsList,
  withTicks,
  type Ctx,
  type PiRoamPrincipal,
  type SessionId,
} from "@earendil-works/pi-roam/v1";
import { Board } from "./contract.ts";
// Trusted, in-process integration. Use the person's own read grant. Never return the note or checklist.
export function offerTasks() {
  const bus = channel("forge.tasks.attention.v1");
  async function read(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
    if (ctx.principal?.kind !== "person") throw Error("Person required");
    const found = await ctx.get(ThingsList, {
      workspace: session,
      kind: Board.name,
      from: "",
    });
    const w = await found.list.watch(ctx);
    const rows = w.value.rows;
    await w.stop();
    if (rows.length !== 1) return null;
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
  return () => bus.unsubscribe(offer);
}
