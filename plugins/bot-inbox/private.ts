// Owner/share checks adapted from Roland Kákonyi's pi-roam-browser (MIT; LICENSE.roland).
import { Availability, enabled } from "./plugin.ts";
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

const defined = (value: unknown) => value !== undefined;

function availabilityList(session: SessionId, ctx: Ctx) {
  return ctx.get(ThingsList, {
    workspace: session,
    kind: Availability.name,
    from: "",
  });
}

export async function available(session: SessionId, ctx: Ctx) {
  const list = await availabilityList(session, ctx);
  const { rows } = await until(list.list, () => true, ctx);
  return !ctx.abortSignal?.aborted && rows.some(enabled);
}

/** Private inheritance alone isn't enough: check direct grants on both objects as well. */
export async function requirePrivate(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
) {
  const denied = () =>
    forbidden("Bot Inbox History requires an owner-only session.");
  const principal = ctx.principal;
  if (principal?.kind !== "person") throw denied();
  const owner = await (await ctx.get(Things, {})).owner({}, ctx);
  if (principal.person !== owner) throw denied();
  const access = await ctx.get(SessionAccess, {
    session,
    callerKey: callerKey(principal),
  });
  const answer = await until(access.answer, defined, ctx);
  if (access.state.value.kind !== "live" || !answer?.ticks.includes("read"))
    throw denied();
  for (const thing of [NO_THING, answer.agentThing]) {
    const share = await ctx.get(ShareList, { workspace: session, thing });
    const current = await until(share.list, defined, ctx);
    if (share.state.value.kind !== "live" || current.moreAfter) throw denied();
    let hasOwner = false;
    for (const { party, owner: isOwner } of current.rows) {
      if (party.kind === "agent" && party.session === session) continue;
      if (party.kind !== "person" || party.person !== owner) throw denied();
      if (isOwner) hasOwner = true;
    }
    if (!hasOwner) throw denied();
  }
  const marker = await availabilityList(session, ctx);
  const list = await until(marker.list, defined, ctx);
  if (
    marker.state.value.kind !== "live" ||
    list.moreAfter ||
    !list.rows.some(enabled)
  )
    throw denied();
  if (
    access.state.value.kind !== "live" ||
    access.answer.value?.agentThing !== answer.agentThing ||
    !access.answer.value.ticks.includes("read")
  )
    throw denied();
  ctx.abortSignal?.throwIfAborted();
  return answer;
}
