import {
  admin,
  viewer,
  ThingsList,
  type Ctx,
  type SessionId,
  obj,
  plugin,
} from "@earendil-works/pi-roam/v1";
export const telegram = plugin("forge.telegram");
export const labels = telegram.messages({
  en: {
    access: "Telegram access",
    unavailable:
      "Pauses linked bots here and below on the next check. Do not send commands while paused. Queued updates may run when you resume.",
  },
});
export const Availability = telegram.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Telegram access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export async function available(session: string, ctx: Ctx) {
  const list = await ctx.get(ThingsList, {
    workspace: session as SessionId,
    kind: Availability.name,
    from: "",
  });
  const w = await list.list.watch(ctx);
  const enabled = w.value.rows.some(
    (r) => r.available && r.letIn && !r.blocked && !r.hidden,
  );
  await w.stop();
  return enabled && !ctx.abortSignal?.aborted;
}
