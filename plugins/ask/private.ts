// Owner/share checks adapted from Roland Kákonyi's pi-roam-browser (MIT; LICENSE.roland).
import {
  ThingsList,
  type Ctx,
  forbidden,
  NO_THING,
  type PiRoamPrincipal,
  type SessionId,
  ShareList,
  until,
} from "@earendil-works/pi-roam/v1";
import {
  callerKey,
  SessionAccess,
  Things,
} from "@earendil-works/pi-roam/v1/server";

import { Tools, available } from "./contract.ts";

export function toolList(workspace: SessionId, ctx: Ctx<PiRoamPrincipal>) {
  return ctx.get(ThingsList, { workspace, kind: Tools.name, from: "" });
}
const defined = (value: unknown) => value !== undefined;
export type WatchScope = {
  revoke: () => void;
  stops: (() => Promise<unknown>)[];
};

/** Private inheritance alone isn't enough: check direct grants on both objects as well. */
export async function requirePrivate(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
  live?: WatchScope,
) {
  const denied = () => forbidden("Pi Ask requires an owner-only session.");
  const principal = ctx.principal;
  if (
    !principal ||
    principal.kind === "server" ||
    (principal.kind === "worker" && principal.session !== session)
  )
    throw denied();
  const owner = await (await ctx.get(Things, {})).owner({}, ctx);
  if (principal.kind === "person" && principal.person !== owner) throw denied();
  const access = await ctx.get(SessionAccess, {
    session,
    callerKey: callerKey(principal),
  });
  const answer = await until(access.answer, defined, ctx);
  if (!answer?.ticks.includes("read")) throw denied();
  for (const thing of [NO_THING, answer.agentThing]) {
    const share = await ctx.get(ShareList, { workspace: session, thing });
    const current = await until(share.list, defined, ctx);
    // A temporary grant must invalidate the card even if it is later undone.
    if (live) {
      const watch = await share.list.watch(ctx);
      live.stops.push(() => watch.stop());
      if (JSON.stringify(current) !== JSON.stringify(watch.value))
        throw denied();
      watch.start(async () => live.revoke());
      void watch.closed.then(live.revoke);
    }
    let hasOwner = false;
    for (const { party, owner: isOwner } of current.rows) {
      if (party.kind === "agent" && party.session === session) continue;
      if (party.kind !== "person" || party.person !== owner) throw denied();
      if (isOwner) hasOwner = true;
    }
    if (!hasOwner) throw denied();
  }
  const tools = await toolList(session, ctx);
  if (live) {
    // No panel may be open while the Telegram bridge is waiting.
    const watch = await tools.list.watch(ctx);
    live.stops.push(() => watch.stop());
    if (!watch.value.rows.some(available)) live.revoke();
    watch.start(async (call) => {
      if (call.kind === "failed" || !call.value.rows.some(available))
        live.revoke();
    });
    void watch.closed.then(live.revoke);
  } else {
    const { rows } = await until(tools.list, () => true, ctx);
    if (!rows.some(available)) throw forbidden("Ask is disabled here.");
  }
  ctx.abortSignal?.throwIfAborted();
  return answer;
}
